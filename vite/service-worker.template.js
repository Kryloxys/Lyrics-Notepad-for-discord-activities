/* Cadence service worker — generated at build time by vite/offlinePlugin.ts. */
/* eslint-disable no-restricted-globals */

const CACHE_VERSION = '__CACHE_VERSION__';
const APP_CACHE_PREFIX = 'cadence-app-';
const APP_CACHE = APP_CACHE_PREFIX + CACHE_VERSION;
const FONT_CACHE = 'cadence-fonts-v1';
const DICTIONARY_FILE = '__DICTIONARY_FILE__';
const PRECACHE_FILES = __PRECACHE_MANIFEST__;

const scopeUrl = new URL(self.registration.scope);
// Save the page under the folder address. Cloudflare redirects /index.html there,
// and browsers refuse to open a saved redirect.
const INDEX_URL = scopeUrl.href;
const toUrl = (file) => (file === 'index.html' ? INDEX_URL : new URL(file, scopeUrl).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(PRECACHE_FILES.map(toUrl)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(APP_CACHE_PREFIX) && key !== APP_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function networkFirstNavigation(request) {
  try {
    // Revalidate with the server: GitHub Pages lets browsers cache HTML for
    // 10 minutes, which kept showing the previous release after a deploy.
    const response = await fetch(request, { cache: 'no-cache' });
    return response;
  } catch {
    const cache = await caches.open(APP_CACHE);
    const cached = await cache.match(INDEX_URL, { ignoreVary: true });
    return cached || Response.error();
  }
}

// Build assets are content-hashed, so a cached copy is always correct. Ignore
// `Vary` (e.g. `Vary: Origin`): precached copies were fetched without an Origin
// header, but module scripts are requested in CORS mode with one.
async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(APP_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(FONT_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached || Response.error());
  return cached || network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === scopeUrl.origin) {
    if (!url.pathname.startsWith(scopeUrl.pathname)) return;
    // The phonetic worker keeps the dictionary in its own cache.
    if (url.pathname.endsWith('/' + DICTIONARY_FILE)) return;
    if (request.mode === 'navigate') {
      event.respondWith(networkFirstNavigation(request));
      return;
    }
    event.respondWith(cacheFirst(request));
    return;
  }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(request));
  }
  // Everything else (Google sign-in, Drive API) goes straight to the network.
});
