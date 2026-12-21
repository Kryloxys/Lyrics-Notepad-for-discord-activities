import { useEffect, useState } from 'react';

const MIN_KEYBOARD_HEIGHT = 140;

/**
 * Height left above the on-screen keyboard while someone is typing, or null when
 * the keyboard is closed. Works whether the browser shrinks the page for the
 * keyboard (Discord, Android) or draws the keyboard over it (Safari).
 */
export function useKeyboardOpen(): number | null {
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !window.matchMedia?.('(any-pointer: coarse)').matches) return;

    let width = viewport.width;
    let fullHeight = viewport.height;

    const update = () => {
      // Pinch zoom also shrinks the visual viewport
      if (viewport.scale > 1.05) return;
      if (Math.abs(viewport.width - width) > 1) {
        width = viewport.width;
        fullHeight = viewport.height;
      }
      fullHeight = Math.max(fullHeight, viewport.height);

      const field = document.activeElement;
      const isTyping =
        field instanceof HTMLElement &&
        (field.matches('input, textarea') || field.isContentEditable) &&
        // Never hide the field being typed in
        !field.closest('.hide-while-typing');
      const isOpen = isTyping && fullHeight - viewport.height > MIN_KEYBOARD_HEIGHT;
      setHeight(isOpen ? Math.round(viewport.height) : null);
    };

    viewport.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    return () => {
      viewport.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
    };
  }, []);

  return height;
}
