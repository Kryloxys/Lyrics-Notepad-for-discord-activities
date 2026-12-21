import { IN_DISCORD } from '../discord/launch';

/**
 * Registers the build-generated service worker (see vite/offlinePlugin.ts) so
 * the app shell loads without a network, and asks the browser to keep our
 * caches (including the CMU dictionary) from being evicted under pressure.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  // Discord needs a network anyway, and a cached shell could outlive a release.
  if (IN_DISCORD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch((err) => {
        console.warn('Rhymer’s Notepad: service worker registration failed', err);
      });

    navigator.storage?.persist?.().catch(() => {
      // Best effort only.
    });
  });
}
