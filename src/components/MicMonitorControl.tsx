import { useEffect, useRef, useState } from 'react';
import { Headphones, Mic, MicOff } from 'lucide-react';
import { isMicAllowedByPage, type useMicMonitor } from '../audio/micMonitor';

/**
 * Beat-bar control that turns live mic monitoring on and off. The monitor
 * state lives in the parent so it survives switching between beat states.
 */
export function MicMonitorControl({ monitor }: { monitor: ReturnType<typeof useMicMonitor> }) {
  const { status, error, volume, setVolume, toggle } = monitor;
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const isOn = status === 'on';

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

  if (!isMicAllowedByPage()) return null;

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={isOn ? 'Mic monitor is on' : 'Mic monitor'}
        title="Hear yourself through your headphones"
        className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded-md border cursor-pointer whitespace-nowrap ${
          isOn
            ? 'border-rose-500/60 bg-rose-500/10 text-rose-600 dark:text-rose-300'
            : 'border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        {isOn ? (
          <span className="relative flex w-2 h-2" aria-hidden="true">
            <span className="absolute inline-flex w-full h-full rounded-full bg-rose-500 opacity-60 animate-ping" />
            <span className="relative inline-flex w-2 h-2 rounded-full bg-rose-500" />
          </span>
        ) : (
          <Mic className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">Monitor</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Mic monitor"
          className="max-sm:fixed max-sm:inset-x-3 sm:absolute sm:right-0 sm:top-full mt-1.5 z-50 sm:w-[280px] rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#12151C] shadow-xl p-3 space-y-3"
        >
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
              Hear myself (live monitor)
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isOn}
              aria-label="Live mic monitor"
              onClick={toggle}
              disabled={status === 'starting'}
              className={`relative w-9 h-5 rounded-full transition-colors shrink-0 cursor-pointer disabled:opacity-60 ${
                isOn ? 'bg-rose-500' : 'bg-slate-300 dark:bg-[#262E3D]'
              }`}
            >
              <span
                className={`absolute top-[2px] w-4 h-4 rounded-full bg-white transition-all ${
                  isOn ? 'left-[18px]' : 'left-[2px]'
                }`}
              />
            </button>
          </label>

          <label className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 w-14 shrink-0">Mic level</span>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Mic monitor volume"
              className="flex-1 h-1.5 accent-rose-500 cursor-pointer"
            />
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 w-9 text-right">
              {Math.round(volume * 100)}%
            </span>
          </label>

          {status === 'starting' && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Starting the microphone…</p>
          )}
          {error && (
            <p className="flex items-start gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
              <MicOff className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
              {error}
            </p>
          )}
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            <Headphones className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
            Wear wired headphones to avoid feedback. Bluetooth headphones can add a
            noticeable delay. Nothing is recorded.
          </p>
        </div>
      )}
    </div>
  );
}
