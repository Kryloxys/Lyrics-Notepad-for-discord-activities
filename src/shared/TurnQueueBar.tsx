import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChevronDown, ChevronUp, Mic, Play, SkipForward, Square } from 'lucide-react';
import type { Person } from './people';
import { TURN_SECONDS_OPTIONS, comingUp, type TurnQueueStore } from './turnQueue';

const BUTTON =
  'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed';
const PLAIN =
  'border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2430]';

/** Each device counts down by itself, so no messages are sent for it. */
function Countdown({ startedAt, seconds }: { startedAt: number; seconds: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [startedAt]);
  const left = Math.min(seconds, Math.max(0, Math.ceil(seconds - (now - startedAt) / 1000)));
  return (
    <span
      role="timer"
      aria-label="Time left"
      className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-300 shrink-0"
    >
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
    </span>
  );
}

/** Who is rapping, who is next, and the buttons to line up. Only shown on the shared pad. */
export function TurnQueueBar({
  queue,
  people,
  online,
}: {
  queue: TurnQueueStore;
  people: Person[];
  online: boolean;
}) {
  // Phones only: wider screens always show everything
  const [open, setOpen] = useState(false);
  const state = useSyncExternalStore(queue.subscribe, queue.get);
  const { line, running, turn, startedAt, seconds } = state;

  const byId = new Map(people.map((person) => [person.id, person]));
  const nameOf = (id: number) => {
    const person = byId.get(id);
    if (!person) return 'Someone';
    return person.isMe ? `${person.name} (you)` : person.name;
  };
  const [next, ...rest] = comingUp(state, (id) => byId.has(id));
  const rapper = running && turn ? turn : null;
  const inLine = people.some((person) => person.isMe && line.includes(person.id));
  const extra = open ? '' : 'max-sm:hidden';

  return (
    <div
      role="region"
      aria-label="Turn queue"
      data-testid="turn-queue-bar"
      className="hide-while-typing flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-1.5 px-3 lg:px-4 py-1.5 border-b border-slate-200 dark:border-[#1E2430] bg-slate-50/90 dark:bg-[#12151C] shrink-0 text-xs text-slate-700 dark:text-slate-200"
    >
      <span className="sr-only" aria-live="polite">
        {rapper && (byId.get(rapper.id)?.isMe ? 'Your turn to rap' : `${nameOf(rapper.id)} is rapping`)}
      </span>

      <div className="flex max-sm:flex-1 max-sm:flex-col sm:items-center sm:gap-x-3 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Mic className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
          {rapper ? (
            <>
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                Now<span className="max-sm:sr-only"> rapping</span>
              </span>
              <span className="font-semibold truncate" title={nameOf(rapper.id)}>
                {nameOf(rapper.id)}
              </span>
              <Countdown key={rapper.n} startedAt={startedAt} seconds={rapper.seconds} />
            </>
          ) : (
            <span className="font-semibold truncate">Turn queue</span>
          )}
        </div>
        <div className="truncate min-w-0">
          {next !== undefined ? (
            <>
              <span className="text-slate-500 dark:text-slate-400">{rapper ? 'Up next' : 'First up'}</span>{' '}
              {nameOf(next)}
            </>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              {rapper ? 'Nobody else in line' : 'Nobody in line yet'}
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        disabled={!online}
        onClick={() => (inLine ? queue.leave() : queue.join())}
        className={`${BUTTON} ${
          inLine ? PLAIN : 'border-emerald-600/40 bg-emerald-600 text-white hover:bg-emerald-700'
        }`}
      >
        {inLine ? 'Leave line' : 'Join line'}
      </button>
      <button
        type="button"
        disabled={!online || (!running && next === undefined)}
        onClick={() => (running ? queue.stop() : queue.start())}
        aria-label={running ? 'Stop turns' : 'Start turns'}
        title={running ? 'Stop turns' : 'Start turns'}
        className={`${BUTTON} ${PLAIN}`}
      >
        {running ? (
          <Square className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span className="max-sm:hidden">{running ? 'Stop' : 'Start'}</span>
      </button>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? 'Hide the rest of the turn queue' : 'Show the rest of the turn queue'}
        className="sm:hidden p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-[#1E2430] shrink-0 cursor-pointer"
      >
        {open ? (
          <ChevronUp className="w-4 h-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
        )}
      </button>

      <div className={`${extra} flex items-center gap-x-2 sm:gap-x-3 min-w-0 max-sm:w-full`}>
        <button
          type="button"
          disabled={!online || !rapper}
          onClick={() => rapper && queue.advance(rapper.n)}
          title="Go to the next person now"
          className={`${BUTTON} ${PLAIN}`}
        >
          <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          Skip
        </button>
        <label className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 shrink-0">
          Turns
          <select
            value={seconds}
            disabled={!online}
            onChange={(e) => queue.setSeconds(Number(e.target.value))}
            aria-label="Turn length"
            title="Applies from the next turn"
            className="px-1.5 py-1 text-xs rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {TURN_SECONDS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}s
              </option>
            ))}
          </select>
        </label>
        {rest.length > 0 && (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-slate-500 dark:text-slate-400 shrink-0">Then</span>
            <ol className="flex items-center gap-1.5 min-w-0 overflow-x-auto" aria-label="Rest of the line">
              {rest.map((id) => (
                <li
                  key={id}
                  className="px-2 py-0.5 whitespace-nowrap shrink-0 rounded-full bg-white dark:bg-[#171C26] border border-slate-200 dark:border-[#262E3D]"
                >
                  {nameOf(id)}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
