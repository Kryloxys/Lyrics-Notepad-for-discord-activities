import { useEffect, useRef, useState } from 'react';
import { SlidersVertical, Volume2, VolumeX } from 'lucide-react';
import { formatDb, GAIN_MAX_DB, GAIN_MIN_DB } from '../audio/beatGain';

interface BeatMixControlProps {
  volume: number;
  onVolumeChange: (v: number) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  gainDb: number;
  onGainChange: (db: number) => void;
}

/** Beat volume and gain, kept separate from the mic monitor level. */
export function BeatMixControl({
  volume,
  onVolumeChange,
  isMuted,
  onToggleMute,
  gainDb,
  onGainChange,
}: BeatMixControlProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const silent = isMuted || volume === 0;

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Beat volume and gain"
        title="Beat volume and gain"
        className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded-md border cursor-pointer whitespace-nowrap ${
          gainDb !== 0 || silent
            ? 'border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            : 'border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        {silent ? (
          <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span className="tabular-nums">{silent ? 'Muted' : `${Math.round(volume * 100)}%`}</span>
        {gainDb !== 0 && <span className="tabular-nums">{formatDb(gainDb)}</span>}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Beat volume and gain"
          className="max-sm:fixed max-sm:inset-x-3 sm:absolute sm:right-0 sm:top-full mt-1.5 z-50 sm:w-[290px] rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#12151C] shadow-xl p-3 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100">
              <SlidersVertical className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
              Beat level
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={isMuted}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#262E3D] text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-3 h-3" aria-hidden="true" /> : <Volume2 className="w-3 h-3" aria-hidden="true" />}
              {isMuted ? 'Unmute' : 'Mute'}
            </button>
          </div>

          <label className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 w-14 shrink-0">Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Beat volume"
              className="flex-1 h-1.5 accent-amber-500 cursor-pointer"
            />
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 w-12 text-right">
              {Math.round((isMuted ? 0 : volume) * 100)}%
            </span>
          </label>

          <label className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 w-14 shrink-0">Gain</span>
            <input
              type="range"
              min={GAIN_MIN_DB}
              max={GAIN_MAX_DB}
              step={1}
              value={gainDb}
              onChange={(e) => onGainChange(Number(e.target.value))}
              onDoubleClick={() => onGainChange(0)}
              aria-label="Beat gain"
              className="flex-1 h-1.5 accent-amber-500 cursor-pointer"
            />
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 w-12 text-right">
              {formatDb(gainDb)}
            </span>
          </label>

          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Gain boosts or cuts a quiet or loud beat. Your mic level is set under Monitor.
            </p>
            {gainDb !== 0 && (
              <button
                type="button"
                onClick={() => onGainChange(0)}
                className="text-[11px] font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer shrink-0"
              >
                Reset gain
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
