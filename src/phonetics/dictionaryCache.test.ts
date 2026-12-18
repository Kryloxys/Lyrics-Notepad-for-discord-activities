import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDictionaryCacheName,
  loadCachedDictionary,
} from './dictionaryCache';

/** Minimal in-memory CacheStorage for Node. */
class FakeCache {
  store = new Map<string, Response>();
  async match(url: string) {
    return this.store.get(url)?.clone();
  }
  async put(url: string, res: Response) {
    this.store.set(url, res);
  }
  async delete(url: string) {
    return this.store.delete(url);
  }
}

class FakeCacheStorage {
  caches = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.caches.has(name)) this.caches.set(name, new FakeCache());
    return this.caches.get(name)!;
  }
  async keys() {
    return [...this.caches.keys()];
  }
  async delete(name: string) {
    return this.caches.delete(name);
  }
}

const URL_V2 = 'https://cadence.test/assets/cmudict.bbbb.json';
const DICT = { rhyme: 'R AY1 M', time: 'T AY1 M' };

test('dictionary is downloaded once, then served from cache while offline', async () => {
  const storage = new FakeCacheStorage();
  let fetches = 0;
  let online = true;
  const deps = {
    caches: storage as unknown as CacheStorage,
    fetch: async () => {
      fetches++;
      if (!online) throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(DICT), { status: 200 });
    },
  };
  const cacheName = getDictionaryCacheName('cmudict.bbbb.json');
  assert.equal(cacheName, 'cadence-cmudict-bbbb');

  // An old dictionary version should be cleaned up after the new download.
  await storage.open('cadence-cmudict-aaaa');
  await storage.open('cadence-app-unrelated');

  const first = await loadCachedDictionary(URL_V2, cacheName, deps);
  assert.equal(first.source, 'network');
  assert.deepEqual(first.raw, DICT);
  assert.deepEqual((await storage.keys()).sort(), ['cadence-app-unrelated', 'cadence-cmudict-bbbb']);

  online = false;
  const second = await loadCachedDictionary(URL_V2, cacheName, deps);
  assert.equal(second.source, 'cache');
  assert.deepEqual(second.raw, DICT);
  assert.equal(fetches, 1);
});

test('corrupt cache entries are replaced, and failures surface without a cache', async () => {
  const storage = new FakeCacheStorage();
  const cacheName = getDictionaryCacheName('cmudict.bbbb.json');
  (await storage.open(cacheName)).store.set(URL_V2, new Response('{"broken":'));

  const repaired = await loadCachedDictionary(URL_V2, cacheName, {
    caches: storage as unknown as CacheStorage,
    fetch: async () => new Response(JSON.stringify(DICT), { status: 200 }),
  });
  assert.equal(repaired.source, 'network');

  await assert.rejects(
    loadCachedDictionary(URL_V2, cacheName, {
      caches: null,
      fetch: async () => new Response('nope', { status: 503 }),
    }),
    /HTTP 503/
  );
});
