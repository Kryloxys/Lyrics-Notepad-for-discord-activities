import {
  analyzeLyrics,
  buildParsedDictionary,
  findAdvancedRhymes,
  findRhymesForWord,
  normalizeToken,
  type ParsedDictionary,
} from './engine';
import {
  getDictionaryCacheName,
  loadCachedDictionary,
  type DictionarySource,
} from './dictionaryCache';
import type { WorkerRequest, WorkerResponse } from './types';

const DICTIONARY_URL = new URL(
  `${import.meta.env.BASE_URL}assets/${__CMUDICT_FILE__}`,
  self.location.origin
).href;
const DICTIONARY_CACHE = getDictionaryCacheName(__CMUDICT_FILE__);

let dictionaryPromise: Promise<ParsedDictionary> | null = null;
let dictionarySource: DictionarySource | null = null;

function loadDictionary(): Promise<ParsedDictionary> {
  if (!dictionaryPromise) {
    dictionaryPromise = (async () => {
      const start = performance.now();
      let parsed: ParsedDictionary;
      let warning: string | undefined;
      try {
        const loaded = await loadCachedDictionary(DICTIONARY_URL, DICTIONARY_CACHE);
        parsed = buildParsedDictionary(loaded.raw);
        dictionarySource = loaded.source;
      } catch (err) {
        // Offline before the dictionary was ever cached: fall back to the
        // engine's spelling-based pronunciation estimates so the editor still
        // highlights something, and retry once the network comes back.
        parsed = buildParsedDictionary({});
        dictionarySource = 'fallback';
        warning =
          err instanceof Error ? err.message : 'Dictionary could not be loaded';
      }
      const readyMsg: WorkerResponse = {
        type: 'READY',
        entryCount: parsed.wordCount,
        loadTimeMs: Math.round(performance.now() - start),
        source: dictionarySource,
        warning,
      };
      self.postMessage(readyMsg);
      return parsed;
    })();
  }
  return dictionaryPromise;
}

self.addEventListener('online', () => {
  if (dictionarySource === 'fallback') {
    dictionaryPromise = null;
    dictionarySource = null;
    void loadDictionary();
  }
});

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'INIT') {
      await loadDictionary();
      return;
    }

    const dict = await loadDictionary();

    if (msg.type === 'ANALYZE') {
      const result = analyzeLyrics(dict, msg.text, {
        requestId: msg.requestId,
        mode: msg.mode,
        filterStopwords: msg.filterStopwords,
      });
      const response: WorkerResponse = {
        type: 'ANALYSIS_RESULT',
        result,
      };
      self.postMessage(response);
      return;
    }

    if (msg.type === 'FIND_RHYMES') {
      const results = msg.queries.map((query) =>
        msg.settings && msg.settings.preset !== 'classic'
          ? findAdvancedRhymes(
              dict,
              query,
              msg.settings,
              msg.requestId,
              undefined,
              msg.pronunciations?.[normalizeToken(query)]
            )
          : findRhymesForWord(dict, query, msg.requestId, msg.limit ?? 48)
      );
      const response: WorkerResponse = {
        type: 'RHYME_SEARCH_RESULT',
        requestId: msg.requestId,
        results,
      };
      self.postMessage(response);
    }
  } catch (err) {
    const errorMsg: WorkerResponse = {
      type: 'ERROR',
      message: err instanceof Error ? err.message : 'Phonetic worker error',
    };
    self.postMessage(errorMsg);
  }
};
