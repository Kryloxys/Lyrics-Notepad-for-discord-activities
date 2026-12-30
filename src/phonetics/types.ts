import type { AdvancedRhymeSettings, RhymeType } from './rhymePattern';

export type RhymeMode = 'internal' | 'end' | 'multisyllable' | 'assonance';

export interface PhonemeEntry {
  word: string;
  phonemes: string[];
  syllables: number;
  stressPattern: string;
  rhymeTail: string;
  rhymeTailSyllables: number;
  stressedVowel: string;
  vowelSkeleton: string;
  source: 'cmu' | 'estimated';
}

export interface WordToken {
  id: string;
  word: string;
  normalized: string;
  lineNumber: number;
  startColumn: number;
  endColumn: number;
  isLineEnd: boolean;
  entry: PhonemeEntry;
  rhymeGroupId: string | null;
  colorIndex: number | null;
}

export interface HighlightSpan {
  id: string;
  lineNumber: number;
  startColumn: number;
  endColumn: number;
  text: string;
}

export interface ManualHighlight extends HighlightSpan {
  colorIndex: number;
}

export interface RhymeGroup {
  id: string;
  rhymeKey: string;
  displayTail: string;
  colorIndex: number;
  syllables: number;
  occurrences: number;
  uniqueWords: string[];
  isCustom?: boolean;
  tokens: Array<{
    id: string;
    word: string;
    lineNumber: number;
    startColumn: number;
    endColumn: number;
    isLineEnd: boolean;
  }>;
}

export interface LineAnalysis {
  lineNumber: number;
  text: string;
  wordCount: number;
  syllables: number;
  stressPattern: string;
  endWord: string | null;
  endRhymeKey: string | null;
  endRhymeGroupId: string | null;
  endColorIndex: number | null;
}

export interface AnalysisStats {
  lineCount: number;
  nonEmptyLineCount: number;
  wordCount: number;
  totalSyllables: number;
  rhymeGroupCount: number;
  rhymingWordCount: number;
  rhymeDensity: number;
  elapsedMs: number;
}

export interface LyricAnalysisResult {
  requestId: number;
  mode: RhymeMode;
  tokens: WordToken[];
  rhymeGroups: RhymeGroup[];
  lines: LineAnalysis[];
  stats: AnalysisStats;
  /** For each `#rhyme-with` word (as its key): whether a line ends in a rhyme for it. */
  rhymeWith: Map<string, boolean>;
}

export interface RhymeSuggestion {
  word: string;
  syllables: number;
  phonemes: string[];
  rhymeTail: string;
  matchType: 'perfect' | 'slant';
}

export interface RhymeSearchResult {
  requestId: number;
  query: string;
  entry: PhonemeEntry | null;
  perfectRhymes: RhymeSuggestion[];
  slantRhymes: RhymeSuggestion[];
  /** Present when the search ran with advanced (non-classic) settings. */
  advanced?: AdvancedRhymeResult | null;
}

export interface AdvancedRhymeMatch {
  word: string;
  syllables: number;
  phonemes: string[];
  type: RhymeType;
  /** Stress map of the matched pronunciation, e.g. "SU". */
  stress: string;
  /** Spoken-frequency rank (1 = most common), when known. */
  rank?: number;
  /** Part-of-speech letters (n, v, a, r, o). */
  pos: string;
}

export interface AdvancedRhymeResult {
  /** The sound pattern the candidates were matched against. */
  pattern: string[];
  /** Number of matches after exclusions, before truncation. */
  total: number;
  matches: AdvancedRhymeMatch[];
  /** Every dictionary pronunciation of the query word. */
  pronunciations: string[][];
  /** Indexes of the pronunciations the search used. */
  used: number[];
}

export type WorkerRequest =
  | {
      type: 'INIT';
    }
  | {
      type: 'ANALYZE';
      requestId: number;
      text: string;
      mode: RhymeMode;
      filterStopwords: boolean;
    }
  | {
      type: 'FIND_RHYMES';
      requestId: number;
      /** One or more words; each gets its own result. */
      queries: string[];
      limit?: number;
      settings?: AdvancedRhymeSettings;
      /** Per word (lower case): which pronunciations to use (advanced search only). */
      pronunciations?: Record<string, number[]>;
    };

export type WorkerResponse =
  | {
      type: 'READY';
      entryCount: number;
      loadTimeMs: number;
      /** Where the CMU dictionary came from: offline cache, network, or neither. */
      source: 'cache' | 'network' | 'fallback';
      warning?: string;
    }
  | {
      type: 'ANALYSIS_RESULT';
      result: LyricAnalysisResult;
    }
  | {
      type: 'RHYME_SEARCH_RESULT';
      requestId: number;
      results: RhymeSearchResult[];
    }
  | {
      type: 'ERROR';
      message: string;
    };
