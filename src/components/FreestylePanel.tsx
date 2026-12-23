import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Dices, Pause, Play, Shuffle, Sparkles } from 'lucide-react';
import { copyText } from '../platform/clipboard';
import {
  DROP_INTERVAL_OPTIONS,
  WORD_COUNT_OPTIONS,
  formatPrompt,
  pickTopic,
  pickWords,
  readFreestyleSettings,
  writeFreestyleSettings,
  type FreestylePrompt,
  type FreestyleSettings,
  type WordPool,
} from '../freestyle/prompts';
import { TAKEOVER_MS, type SharedPromptStore } from '../shared/sharedPrompt';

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

const newDrop = () => Math.random().toString(36).slice(2, 10);
const subscribeToNothing = () => () => {};
const getNothing = () => null;

/**
 * Freestyle prompts: a topic to rap about and random words to work in,
 * with optional timed word drops for practice sessions. While `shared` is set,
 * everyone on the shared pad sees the same prompt.
 */
export function FreestylePanel({ shared }: { shared: SharedPromptStore | null }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mine, setMine] = useState<FreestylePrompt>(() => {
    const settings = readFreestyleSettings();
    return {
      ...settings,
      topic: pickTopic(),
      words: pickWords(settings.pool, settings.wordCount),
      running: false,
      drop: newDrop(),
    };
  });
  const [myStart, setMyStart] = useState(0);
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);

  // On the shared pad everyone sees one prompt, and anyone can change it.
  const group = useSyncExternalStore(shared?.subscribe ?? subscribeToNothing, shared?.get ?? getNothing);
  const prompt = group?.prompt ?? mine;
  const startedAt = group?.startedAt ?? myStart;
  const { topic, words, running, dropSeconds, drop } = prompt;
  const promptRef = useRef(prompt);
  promptRef.current = prompt;

  useEffect(() => {
    try {
      localStorage.setItem(OPEN_KEY, open ? '1' : '0');
    } catch {
      // ignore
    }
  }, [open]);

  const { pool: myPool, wordCount: myWordCount, dropSeconds: myDropSeconds } = mine;
  useEffect(
    () => writeFreestyleSettings({ pool: myPool, wordCount: myWordCount, dropSeconds: myDropSeconds }),
    [myPool, myWordCount, myDropSeconds]
  );

  const change = useCallback(
    (patch: Partial<FreestylePrompt>) => {
      const next = { ...promptRef.current, ...patch };
      if (shared) {
        shared.set(next);
        return;
      }
      if (patch.drop !== undefined) setMyStart(Date.now());
      setMine(next);
    },
    [shared]
  );

  /** Deals new words and starts the countdown again. */
  const deal = useCallback(
    (patch: Partial<FreestyleSettings> = {}) => {
      const { pool, wordCount, words: old } = { ...promptRef.current, ...patch };
      change({ ...patch, words: pickWords(pool, wordCount, Math.random, old), drop: newDrop() });
    },
    [change]
  );

  // Nobody on the pad has shared a prompt yet: offer mine, taking turns so that
  // people who join together do not all do it.
  const waiting = shared !== null && group === null;
  useEffect(() => {
    if (!waiting || !shared) return;
    const timer = setTimeout(
      () => shared.set({ ...promptRef.current, running: false }),
      TAKEOVER_MS * (shared.turn() + 1)
    );
    return () => clearTimeout(timer);
  }, [waiting, shared]);

  // Timed word drops. On the shared pad they carry on while this panel is closed.
  const counting = running && dropSeconds > 0;
  const dealing = counting && (open || group !== null);
  useEffect(() => {
    if (!dealing) return;
    const wait = startedAt + dropSeconds * 1000 - Date.now();
    const timer = setTimeout(() => deal(), Math.max(0, wait) + (shared ? shared.turn() * TAKEOVER_MS : 0));
    return () => clearTimeout(timer);
  }, [dealing, dropSeconds, startedAt, drop, deal, shared]);

  const timedDrops = counting && open;
  useEffect(() => {
    if (!timedDrops) return;
    let raf = 0;
    const tick = () => {
      setProgress(Math.min(1, Math.max(0, (Date.now() - startedAt) / (dropSeconds * 1000))));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [timedDrops, dropSeconds, startedAt]);

  const handleCopy = async () => {
    if (!(await copyText(formatPrompt(topic, words)))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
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
          {group ? (
            <span className="font-normal text-left">· {words.join(', ')}</span>
          ) : (
            <span className="hidden sm:inline text-slate-400 dark:text-slate-500 font-normal">
              · random words and topics to rap off of
            </span>
          )}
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
              onClick={() => change({ topic: pickTopic(Math.random, topic) })}
              className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              title="New topic"
            >
              <Shuffle className="w-3 h-3" aria-hidden="true" />
              New
            </button>
            {shared && (
              <span className="text-emerald-700 dark:text-emerald-300" data-testid="shared-prompt-note">
                Everyone on the pad sees this
              </span>
            )}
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
            key={`${drop}-${w}`}
            className="px-2.5 py-1 rounded-md text-base sm:text-lg font-bold tracking-tight bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
          >
            {w}
          </span>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => deal()} className={buttonClass}>
          <Dices className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
          New words
        </button>

        <label className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          Words
          <select
            className={selectClass}
            value={prompt.wordCount}
            onChange={(e) => deal({ wordCount: Number(e.target.value) })}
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
            value={prompt.pool}
            onChange={(e) => deal({ pool: e.target.value as WordPool })}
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
            value={prompt.dropSeconds}
            onChange={(e) => {
              const seconds = Number(e.target.value);
              change({ dropSeconds: seconds, drop: newDrop(), running: seconds > 0 && running });
            }}
            aria-label="New words every"
          >
            {DROP_INTERVAL_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s === 0 ? 'Off' : `Every ${s}s`}
              </option>
            ))}
          </select>
        </label>

        {prompt.dropSeconds > 0 && (
          <button
            type="button"
            onClick={() => change({ running: !running, drop: newDrop() })}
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
