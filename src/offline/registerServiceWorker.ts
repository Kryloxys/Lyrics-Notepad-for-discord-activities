/**
 * Registers the build-generated service worker (see vite/offlinePlugin.ts) so
 * the app shell loads without a network, and asks the browser to keep our
 * caches (including the CMU dictionary) from being evicted under pressure.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch((err) => {
        console.warn('Rhyme Book: service worker registration failed', err);
      });

    navigator.storage?.persist?.().catch(() => {
      // Best effort only.
    });
  });
}
