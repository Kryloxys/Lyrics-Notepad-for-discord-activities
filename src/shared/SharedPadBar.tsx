import { useState } from 'react';
import { Loader2, LogOut, Pencil, Users } from 'lucide-react';
import { MAX_NAME_LENGTH } from './room';
import type { SharedPad } from './useSharedPad';

const BUTTON =
  'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer';
const PLAIN =
  'border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2430]';

/** Join or leave the group's pad, and see who is on it. Only shown inside Discord. */
export function SharedPadBar({ pad }: { pad: SharedPad }) {
  const [draftName, setDraftName] = useState<string | null>(null);
  if (!pad.available) return null;

  const saveName = () => {
    if (draftName !== null) pad.setName(draftName);
    setDraftName(null);
  };

  return (
    <div
      role="region"
      aria-label="Shared pad"
      data-testid="shared-pad-bar"
      className={`flex ${pad.session ? '' : 'flex-wrap'} sm:flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-1.5 px-3 lg:px-4 py-1.5 sm:py-2 border-b border-slate-200 dark:border-[#1E2430] shrink-0 text-xs ${
        pad.session ? 'bg-emerald-500/10' : 'bg-slate-50/90 dark:bg-[#12151C]'
      }`}
    >
      {pad.session ? (
        <>
          <span role="status" className="font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
            {pad.status === 'reconnecting' ? 'Shared pad · reconnecting…' : 'Shared pad'}
          </span>

          <ul className="flex sm:flex-wrap items-center gap-1.5 min-w-0 max-sm:overflow-x-auto" aria-label="People on this pad">
            {pad.people.map((person) => (
              <li
                key={person.id}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 whitespace-nowrap shrink-0 rounded-full bg-white dark:bg-[#171C26] border border-slate-200 dark:border-[#262E3D] text-slate-700 dark:text-slate-200"
              >
                <span
                  className={`shared-dot shared-color-${person.colorIndex}`}
                  aria-hidden="true"
                />
                {person.isMe && draftName !== null ? (
                  <input
                    autoFocus
                    value={draftName}
                    maxLength={MAX_NAME_LENGTH}
                    aria-label="Your name on the shared pad"
                    onChange={(e) => setDraftName(e.target.value)}
                    onBlur={saveName}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveName();
                      if (e.key === 'Escape') setDraftName(null);
                    }}
                    className="w-28 bg-transparent border-b border-amber-500 outline-none"
                  />
                ) : person.isMe ? (
                  <button
                    type="button"
                    onClick={() => setDraftName(pad.name)}
                    title="Change your name"
                    className="inline-flex items-center gap-1 cursor-pointer"
                  >
                    {person.name} (you)
                    <Pencil className="w-3 h-3 opacity-60" aria-hidden="true" />
                  </button>
                ) : (
                  <span>{person.name}</span>
                )}
              </li>
            ))}
          </ul>

          <span
            className="hidden sm:inline text-slate-500 dark:text-slate-400"
            title="This pad disappears when everyone leaves"
          >
            Not kept. Save a copy.
          </span>

          <button
            type="button"
            onClick={pad.leave}
            aria-label="Back to my pad"
            className={`${BUTTON} ${PLAIN} ml-auto`}
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="sm:hidden">Leave</span>
            <span className="hidden sm:inline">Back to my pad</span>
          </button>
        </>
      ) : pad.status === 'connecting' ? (
        <>
          <span role="status" className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            Joining the shared pad…
          </span>
          <button type="button" onClick={pad.leave} className={`${BUTTON} ${PLAIN}`}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={pad.join}
            className={`${BUTTON} border-emerald-600/40 bg-emerald-600 text-white hover:bg-emerald-700`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            Join shared pad
          </button>
          <span role="status" className="text-slate-500 dark:text-slate-400">
            {pad.status === 'failed'
              ? 'Could not connect. Your private lyrics are unchanged. Try again.'
              : 'Write together. It clears when everyone leaves. Your own lyrics stay private.'}
          </span>
        </>
      )}
    </div>
  );
}
