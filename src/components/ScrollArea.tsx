import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

interface ScrollAreaProps {
  className?: string;
  children: ReactNode;
}

const MIN_THUMB = 32;

/**
 * Vertical scroll container with an always-visible, draggable scrollbar.
 * Mobile browsers hide native scrollbars, so long rhyme lists looked cut off;
 * this draws its own track and thumb that work with touch, mouse and pen.
 */
export function ScrollArea({ className = '', children }: ScrollAreaProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startY: number; startScroll: number } | null>(null);
  const [thumb, setThumb] = useState<{ top: number; height: number } | null>(null);

  const update = useCallback(() => {
    const vp = viewportRef.current;
    const track = trackRef.current;
    if (!vp || !track) return;
    const { scrollHeight, clientHeight, scrollTop } = vp;
    if (scrollHeight <= clientHeight + 1) {
      setThumb(null);
      return;
    }
    const trackH = track.clientHeight;
    const height = Math.max(MIN_THUMB, (clientHeight / scrollHeight) * trackH);
    const top = (scrollTop / (scrollHeight - clientHeight)) * (trackH - height);
    setThumb({ top, height });
  }, []);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(vp);
    const content = vp.firstElementChild;
    if (content) ro.observe(content);
    const mo = new MutationObserver(update);
    mo.observe(vp, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [update]);

  const scrollToTrackY = (clientY: number) => {
    const vp = viewportRef.current;
    const track = trackRef.current;
    if (!vp || !track || !thumb) return;
    const rect = track.getBoundingClientRect();
    const ratio = (clientY - rect.top - thumb.height / 2) / (rect.height - thumb.height);
    vp.scrollTop = Math.max(0, Math.min(1, ratio)) * (vp.scrollHeight - vp.clientHeight);
  };

  const onThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const vp = viewportRef.current;
    if (!vp) return;
    dragRef.current = { startY: e.clientY, startScroll: vp.scrollTop };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const vp = viewportRef.current;
    const track = trackRef.current;
    if (!drag || !vp || !track || !thumb) return;
    const scrollable = vp.scrollHeight - vp.clientHeight;
    const trackSpace = track.clientHeight - thumb.height;
    if (trackSpace <= 0) return;
    vp.scrollTop = drag.startScroll + ((e.clientY - drag.startY) / trackSpace) * scrollable;
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  return (
    <div className={`relative flex-1 min-h-0 ${className}`}>
      <div
        ref={viewportRef}
        onScroll={update}
        className="h-full overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-3"
      >
        <div>{children}</div>
      </div>
      <div
        ref={trackRef}
        aria-hidden="true"
        onPointerDown={(e) => scrollToTrackY(e.clientY)}
        className={`absolute top-1 bottom-1 right-0.5 w-2.5 rounded-full bg-slate-200/70 dark:bg-[#1E2430] touch-none ${
          thumb ? '' : 'hidden'
        }`}
      >
        {thumb && (
          <div
            onPointerDown={onThumbPointerDown}
            onPointerMove={onThumbPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{ top: thumb.top, height: thumb.height }}
            className="absolute left-0 right-0 rounded-full bg-slate-400 dark:bg-slate-500 hover:bg-amber-500 active:bg-amber-500 cursor-grab active:cursor-grabbing"
          />
        )}
      </div>
    </div>
  );
}
