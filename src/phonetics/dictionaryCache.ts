import type { RawDictionary } from './engine';

/**
 * Downloads the CMU Pronouncing Dictionary once and keeps it in Cache Storage
 * so rhyme detection works offline on later visits.
 */

export const CMUDICT_CACHE_PREFIX = 'cadence-cmudict-';

export type DictionarySource = 'cache' | 'network' | 'fallback';

export interface CachedDictionaryResult {
  raw: RawDictionary;
  source: 'cache' | 'network';
}

export interface DictionaryCacheDeps {
  fetch: (input: string) => Promise<Response>;
  caches?: CacheStorage | null;
}

/** One cache per dictionary build, so a new dictionary version replaces the old one. */
export function getDictionaryCacheName(fileName: string): string {
  const match = /cmudict\.([a-z0-9]+)\.json$/i.exec(fileName);
  return `${CMUDICT_CACHE_PREFIX}${match ? match[1] : fileName}`;
}

function assertRawDictionary(value: unknown): RawDictionary {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Dictionary file is not a word → pronunciation map');
  }
  const record = value as Record<string, unknown>;
  // Spot-check a known entry rather than walking all 130k+ keys.
  if (typeof record['rhyme'] !== 'string') {
    throw new Error('Dictionary file is missing expected entries');
  }
  return record as RawDictionary;
}

async function openCache(
  cacheStorage: CacheStorage | null | undefined,
  cacheName: string
): Promise<Cache | null> {
  if (!cacheStorage) return null;
  try {
    return await cacheStorage.open(cacheName);
  } catch {
    // Cache Storage is unavailable on insecure origins and in some private modes.
    return null;
  }
}

async function pruneOldDictionaryCaches(
  cacheStorage: CacheStorage,
  keepName: string
): Promise<void> {
  const keys = await cacheStorage.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith(CMUDICT_CACHE_PREFIX) && key !== keepName)
      .map((key) => cacheStorage.delete(key))
  );
}

export async function loadCachedDictionary(
  url: string,
  cacheName: string,
  deps: DictionaryCacheDeps = {
    fetch: (input) => fetch(input),
    caches: typeof caches === 'undefined' ? null : caches,
  }
): Promise<CachedDictionaryResult> {
  const cache = await openCache(deps.caches, cacheName);

  if (cache) {
    const hit = await cache.match(url);
    if (hit) {
      try {
        return { raw: assertRawDictionary(await hit.json()), source: 'cache' };
      } catch {
        // Corrupt cache entry: drop it and download again.
        await cache.delete(url);
      }
    }
  }

  const response = await deps.fetch(url);
  if (!response.ok) {
    throw new Error(`Dictionary download failed (HTTP ${response.status})`);
  }
  const copy = response.clone();
  const raw = assertRawDictionary(await response.json());

  if (cache && deps.caches) {
    try {
      await cache.put(url, copy);
      await pruneOldDictionaryCaches(deps.caches, cacheName);
    } catch {
      // Quota or storage errors only cost us offline support, not this session.
    }
  }

  return { raw, source: 'network' };
}
