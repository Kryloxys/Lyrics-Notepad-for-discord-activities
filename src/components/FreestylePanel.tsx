import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Dices, Pause, Play, Shuffle, Sparkles } from 'lucide-react';
import {
  DROP_INTERVAL_OPTIONS,
  WORD_COUNT_OPTIONS,
  formatPrompt,
  pickTopic,
  pickWords,
  readFreestyleSettings,
  writeFreestyleSettings,
  type FreestyleSettings,
  type WordPool,
} from '../freestyle/prompts';

const OPEN_KEY = 'cadence.freestyle.open';

const POOL_LABELS: Record<WordPool, string> = {
  everyday: 'Everyday',
  challenge: 'Challenge',
  mixed: 'Mixed',
};

const selectClass =
  'px-1.5 py-1 text-xs rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 cursor-pointer';
const buttonClass =
  'inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer whitespace-nowrap';

/**
 * Freestyle prompts: a topic to rap about and random words to work in,
 * with optional timed word drops for practice sessions.
 */
export function FreestylePanel() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [settings, setSettings] = useState<FreestyleSettings>(() => readFreestyleSettings());
  const [topic, setTopic] = useState<string>(() => pickTopic());
  const [words, setWords] = useState<string[]>(() => pickWords(settings.pool, settings.wordCount));
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [dropKey, setDropKey] = useState(0);
  const wordsRef = useRef(words);
  wordsRef.current = words;

  useEffect(() => {
    try {
      localStorage.setItem(OPEN_KEY, open ? '1' : '0');
    } catch {
      // ignore
    }
  }, [open]);

  useEffect(() => writeFreestyleSettings(settings), [settings]);

  const newWords = useCallback(() => {
    setWords(pickWords(settings.pool, settings.wordCount, Math.random, wordsRef.current));
    setDropKey((k) => k + 1);
  }, [settings.pool, settings.wordCount]);

  const updateSettings = (patch: Partial<FreestyleSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (patch.pool !== undefined || patch.wordCount !== undefined) {
      setWords(pickWords(next.pool, next.wordCount, Math.random, wordsRef.current));
      setDropKey((k) => k + 1);
    }
    if (patch.dropSeconds === 0) setRunning(false);
  };

  // Timed word drops: new words every N seconds while running
  const timedDrops = running && settings.dropSeconds > 0 && open;
  useEffect(() => {
    if (!timedDrops) {
      setProgress(0);
      return;
    }
    const total = settings.dropSeconds * 1000;
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const elapsed = performance.now() - start;
      if (elapsed >= total) {
        newWords();
        return;
      }
      setProgress(elapsed / total);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timedDrops, settings.dropSeconds, dropKey, newWords]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatPrompt(topic, words));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: nothing else to do
    }
  };

  if (!open) {
    return (
      <div className="px-3 lg:px-4 py-1.5 border-b border-slate-200 dark:border-[#1E2430] bg-slate-50/90 dark:bg-[#12151C] shrink-0">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
          Freestyle prompts
          <span className="hidden sm:inline text-slate-400 dark:text-slate-500 font-normal">
            · random words and topics to rap off of
          </span>
          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="relative px-3 lg:px-4 py-2.5 border-b border-slate-200 dark:border-[#1E2430] bg-slate-50/90 dark:bg-[#12151C] shrink-0"
      role="region"
      aria-label="Freestyle prompts"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
            <span className="uppercase tracking-wide font-semibold">Topic</span>
            <button
              type="button"
              onClick={() => setTopic((t) => pickTopic(Math.random, t))}
              className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              title="New topic"
            >
              <Shuffle className="w-3 h-3" aria-hidden="true" />
              New
            </button>
          </div>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100" aria-live="polite">
            {topic}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-expanded={true}
          aria-label="Hide freestyle prompts"
          className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-[#1E2430] cursor-pointer"
        >
          <ChevronUp className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2" aria-live="polite" aria-label="Words to use">
        {words.map((w) => (
          <span
            key={`${dropKey}-${w}`}
            className="px-2.5 py-1 rounded-md text-base sm:text-lg font-bold tracking-tight bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
          >
            {w}
          </span>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={newWords} className={buttonClass}>
          <Dices className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
          New words
        </button>

        <label className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          Words
          <select
            className={selectClass}
            value={settings.wordCount}
            onChange={(e) => updateSettings({ wordCount: Number(e.target.value) })}
            aria-label="How many words"
          >
            {WORD_COUNT_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          Type
          <select
            className={selectClass}
            value={settings.pool}
            onChange={(e) => updateSettings({ pool: e.target.value as WordPool })}
            aria-label="Word type"
            title="Challenge words are longer and harder to rhyme"
          >
            {(Object.keys(POOL_LABELS) as WordPool[]).map((p) => (
              <option key={p} value={p}>
                {POOL_LABELS[p]}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          Auto-drop
          <select
            className={selectClass}
            value={settings.dropSeconds}
            onChange={(e) => updateSettings({ dropSeconds: Number(e.target.value) })}
            aria-label="New words every"
          >
            {DROP_INTERVAL_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s === 0 ? 'Off' : `Every ${s}s`}
              </option>
            ))}
          </select>
        </label>

        {settings.dropSeconds > 0 && (
          <button
            type="button"
            onClick={() => {
              setRunning((r) => !r);
              setDropKey((k) => k + 1);
            }}
            className={`${buttonClass} ${running ? 'border-amber-500/60 text-amber-700 dark:text-amber-300' : ''}`}
          >
            {running ? (
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {running ? 'Pause drops' : 'Start drops'}
          </button>
        )}

        <button
          type="button"
          onClick={handleCopy}
          className={`${buttonClass} ml-auto`}
          title="Copy the topic and words to paste in Discord"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {copied ? 'Copied' : 'Copy for Discord'}
        </button>
      </div>

      {timedDrops && (
        <div className="absolute left-0 bottom-0 h-0.5 w-full bg-transparent" aria-hidden="true">
          <div className="h-full bg-amber-500" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </div>
  );
}
