import { useEffect } from 'react';

interface UnsavedLyricsDialogProps {
  isOpen: boolean;
  onSaveFirst: () => void;
  onDiscard: () => void;
  onKeepWriting: () => void;
}

/** Asked before a new page or a saved writing replaces lyrics that were never saved. */
export function UnsavedLyricsDialog({
  isOpen,
  onSaveFirst,
  onDiscard,
  onKeepWriting,
}: UnsavedLyricsDialogProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKeepWriting();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onKeepWriting]);

  if (!isOpen) return null;

  const plainButtonClass =
    'px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer whitespace-nowrap';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onKeepWriting();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="unsaved-lyrics-title"
        aria-describedby="unsaved-lyrics-text"
        className="w-full max-w-md rounded-xl bg-white dark:bg-[#12151C] border border-slate-200 dark:border-[#262E3D] shadow-2xl p-5"
      >
        <h2
          id="unsaved-lyrics-title"
          className="font-display text-base font-bold text-slate-900 dark:text-slate-100"
        >
          Save these lyrics first?
        </h2>
        <p
          id="unsaved-lyrics-text"
          className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400"
        >
          They are not in your saved writings, so they will be gone if you go on without saving.
        </p>
        <div className="mt-4 flex flex-col sm:flex-row sm:justify-end gap-2">
          <button type="button" autoFocus onClick={onKeepWriting} className={plainButtonClass}>
            Keep writing
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="px-3.5 py-2.5 text-xs font-medium rounded-lg border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer whitespace-nowrap"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={onSaveFirst}
            className="px-3.5 py-2.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            Save first
          </button>
        </div>
      </div>
    </div>
  );
}
