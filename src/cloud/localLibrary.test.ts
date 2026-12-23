import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteSavedWriting,
  renameSavedWriting,
  upsertSavedWriting,
  type SavedWriting,
} from '../phonetics/storage';
import type { LibrarySnapshot } from './library';
import {
  isLibraryKey,
  pullLocalLibrary,
  readLocalLibrary,
  readOpenPage,
  saveLocalLibrary,
  writeOpenPage,
  type LocalStore,
} from './localLibrary';

const KEY_WRITINGS = 'cadence.savedWritings.v1';
const KEY_DELETED = 'cadence.deletedWritings.v1';

function writing(id: string, updatedAt: number, lyrics = `lyrics ${id}`): SavedWriting {
  return {
    id,
    title: `Title ${id}`,
    lyrics,
    mode: 'internal',
    filterStopwords: true,
    autoHighlightsEnabled: true,
    manualHighlights: [],
    suppressedHighlights: [],
    updatedAt,
  };
}

/** One browser's storage. Like a real one, it tells every tab but the writer. */
class Browser {
  readonly data = new Map<string, string>();
  readonly tabs: Tab[] = [];
  readonly events: Array<{ to: Tab; key: string }> = [];
  writes: string[] = [];

  storeFor(writer?: Tab): LocalStore {
    const tell = (key: string) => {
      for (const to of this.tabs) if (to !== writer) this.events.push({ to, key });
    };
    return {
      getItem: (key) => this.data.get(key) ?? null,
      setItem: (key, value) => {
        this.writes.push(key);
        if (this.data.get(key) === value) return;
        this.data.set(key, value);
        tell(key);
      },
      removeItem: (key) => {
        if (this.data.delete(key)) tell(key);
      },
    };
  }

  /** Delivers events until all is quiet. Fails if the tabs keep answering each other. */
  settle() {
    for (let i = 0; this.events.length > 0; i++) {
      assert.ok(i < 100, 'the tabs keep writing to each other');
      const { to, key } = this.events.shift()!;
      if (isLibraryKey(key)) to.pull();
    }
  }

  open(): Tab {
    const tab = new Tab(this);
    this.tabs.push(tab);
    return tab;
  }
}

class Tab {
  readonly store: LocalStore;
  library: LibrarySnapshot;

  constructor(browser: Browser) {
    this.store = browser.storeFor(this);
    this.library = readLocalLibrary(this.store);
  }

  pull() {
    this.library = pullLocalLibrary(this.library, this.store);
  }

  save(writings: SavedWriting[], deleted = this.library.deleted) {
    this.library = saveLocalLibrary({ writings, deleted }, this.store);
  }

  add(w: SavedWriting) {
    this.save([w, ...this.library.writings.filter((old) => old.id !== w.id)]);
  }

  remove(id: string, at: number) {
    this.save(deleteSavedWriting(this.library.writings, id), {
      ...this.library.deleted,
      [id]: at,
    });
  }

  get lyrics() {
    return Object.fromEntries(this.library.writings.map((w) => [w.id, w.lyrics]));
  }
}

test('writings saved in two tabs are both kept, even before either tab hears of it', () => {
  const browser = new Browser();
  const [a, b] = [browser.open(), browser.open()];
  a.add(writing('a', 100));
  b.add(writing('b', 200));
  const both = { a: 'lyrics a', b: 'lyrics b' };
  assert.deepEqual(browser.open().lyrics, both);
  browser.settle();
  assert.deepEqual(a.lyrics, both);
  assert.deepEqual(b.lyrics, both);
});

test('a writing deleted in one tab stays deleted', () => {
  const browser = new Browser();
  const a = browser.open();
  a.add(writing('a', 100));
  a.add(writing('b', 100));
  const b = browser.open();
  a.remove('a', 150);
  // The other tab saves something before it hears of the deletion
  b.add(writing('c', 160));
  assert.deepEqual(Object.keys(b.lyrics).sort(), ['b', 'c']);
  browser.settle();
  for (const tab of [a, b, browser.open()]) {
    assert.deepEqual(Object.keys(tab.lyrics).sort(), ['b', 'c']);
    assert.deepEqual(tab.library.deleted, { a: 150 });
  }
});

test('deletions are stored before writings, and a half-stored change is understood', () => {
  const browser = new Browser();
  const a = browser.open();
  a.add(writing('a', 100));
  a.add(writing('b', 100));
  const b = browser.open();
  browser.settle();
  browser.writes = [];
  a.remove('a', 150);
  assert.deepEqual(browser.writes, [KEY_DELETED, KEY_WRITINGS]);

  // As seen by the other tab between those two writes
  browser.data.set(KEY_WRITINGS, JSON.stringify([writing('a', 100), writing('b', 100)]));
  browser.writes = [];
  b.pull();
  assert.deepEqual(Object.keys(b.lyrics), ['b']);
  assert.deepEqual(browser.writes, []);
});

test('the newest edit wins in every tab', () => {
  const browser = new Browser();
  const a = browser.open();
  a.add(writing('a', 100));
  const b = browser.open();
  browser.settle();
  b.add(writing('a', 300, 'newer'));
  a.add(writing('a', 200, 'older'));
  assert.equal(a.lyrics.a, 'newer');
  browser.settle();
  for (const tab of [a, b, browser.open()]) assert.equal(tab.lyrics.a, 'newer');
});

test('equal timestamps never make tabs answer each other', () => {
  const browser = new Browser();
  const tabs = [browser.open(), browser.open(), browser.open()];
  tabs.forEach((tab, i) => {
    tab.library = { writings: [writing('a', 100, `version ${i}`)], deleted: {} };
  });
  browser.data.set(KEY_WRITINGS, JSON.stringify([writing('a', 100, 'version 1')]));
  browser.writes = [];
  tabs.forEach((tab) => tab.pull());
  browser.settle();
  assert.deepEqual(browser.writes, []);
  for (const tab of tabs) assert.equal(tab.lyrics.a, 'version 1');
});

test('a listening tab writes back only what storage lacks', () => {
  const browser = new Browser();
  const a = browser.open();
  a.add(writing('a', 100));
  a.add(writing('b', 100));
  const b = browser.open();
  browser.settle();
  // A tab from before this update stores its own list over everything
  browser.data.set(KEY_WRITINGS, JSON.stringify([writing('a', 200, 'old tab')]));
  browser.writes = [];
  b.pull();
  assert.equal(browser.writes.length, 2);
  browser.settle();
  assert.equal(browser.writes.length, 2);
  assert.deepEqual(browser.open().lyrics, { a: 'old tab', b: 'lyrics b' });
});

test('nothing is written when nothing changed', () => {
  const browser = new Browser();
  const a = browser.open();
  a.save([]);
  assert.deepEqual(browser.writes, []);
  a.add(writing('a', 100));
  browser.writes = [];
  const before = a.library;
  a.save(before.writings);
  a.pull();
  assert.deepEqual(browser.writes, []);
  assert.equal(a.library.writings, before.writings);
});

test('damaged or missing storage never wipes what a tab holds', () => {
  for (const raw of ['{nope', '"text"', 'null', '{"a":1}', '[1,null,{"id":"x"}]']) {
    const browser = new Browser();
    const a = browser.open();
    a.add(writing('a', 100));
    browser.data.set(KEY_WRITINGS, raw);
    browser.data.set(KEY_DELETED, raw);
    a.pull();
    assert.deepEqual(a.lyrics, { a: 'lyrics a' });
    assert.deepEqual(browser.open().lyrics, { a: 'lyrics a' });
  }
  // The good entries of a partly damaged list are still used
  const browser = new Browser();
  browser.data.set(KEY_WRITINGS, JSON.stringify([null, writing('a', 100), { id: 'b' }]));
  browser.data.set(KEY_DELETED, JSON.stringify({ c: 'soon', d: 5 }));
  assert.deepEqual(browser.open().lyrics, { a: 'lyrics a' });
  assert.deepEqual(browser.open().library.deleted, { d: 5 });
});

test('erased data is not put back by a tab that is only looking', () => {
  const browser = new Browser();
  const a = browser.open();
  a.add(writing('a', 100));
  browser.data.clear();
  browser.writes = [];
  assert.equal(isLibraryKey(null), false);
  a.pull();
  assert.deepEqual(browser.writes, []);
  assert.deepEqual(a.lyrics, { a: 'lyrics a' });
});

test('blocked or full storage keeps everything in the tab', () => {
  const fail = () => {
    throw new Error('blocked');
  };
  const blocked: LocalStore = { getItem: fail, setItem: fail, removeItem: fail };
  const mine = { writings: [writing('a', 100)], deleted: {} };
  assert.equal(saveLocalLibrary(mine, blocked), mine);
  assert.equal(pullLocalLibrary(mine, blocked), mine);
  writeOpenPage({ ...mine.writings[0], activeSavedId: 'a' }, mine.writings[0], blocked);
  assert.equal(readOpenPage(mine, blocked).lyrics, '');
});

test('an edit is always newer than the version it replaces, even one from a fast clock', () => {
  const ahead = writing('a', 9_000);
  const { saved } = upsertSavedWriting([ahead], { ...ahead, lyrics: 'edited here' }, 1_000);
  assert.equal(saved.updatedAt, 9_001);
  assert.equal(renameSavedWriting([ahead], 'a', 'New name', 1_000)[0].updatedAt, 9_001);

  const browser = new Browser();
  const a = browser.open();
  a.add(ahead);
  a.add(saved);
  assert.equal(browser.open().lyrics.a, 'edited here');
});

test('the page to start with takes its rhyme mode and word filter from the open writing', () => {
  const store = new Browser().storeFor();
  const open: SavedWriting = { ...writing('a', 100), mode: 'end', filterStopwords: false };
  writeOpenPage({ ...open, activeSavedId: 'a' }, open, store);
  const page = readOpenPage({ writings: [open], deleted: {} }, store);
  assert.equal(page.activeSavedId, 'a');
  assert.equal(page.mode, 'end');
  assert.equal(page.filterStopwords, false);

  // An unsaved page keeps the defaults
  writeOpenPage({ ...open, activeSavedId: null }, null, store);
  const draft = readOpenPage({ writings: [open], deleted: {} }, store);
  assert.deepEqual([draft.activeSavedId, draft.mode, draft.filterStopwords], [null, 'internal', true]);
});

test('starting up never puts old or unrelated lyrics over a saved writing', () => {
  const store = new Browser().storeFor();
  const old = writing('a', 100, 'old');
  writeOpenPage({ ...old, activeSavedId: 'a' }, old, store);

  // Changed since by another tab or device: that version is shown
  const newer = { writings: [writing('a', 200, 'newer')], deleted: {} };
  assert.equal(readOpenPage(newer, store).lyrics, 'newer');
  assert.equal(readOpenPage(newer, store).activeSavedId, 'a');

  // Deleted since: the lyrics stay as an unsaved page
  const gone = readOpenPage({ writings: [], deleted: { a: 200 } }, store);
  assert.deepEqual([gone.lyrics, gone.activeSavedId], ['old', null]);

  // Lyrics of one tab next to the writing of another, as older versions could leave
  store.setItem('cadence.lyrics.v1', 'something else');
  for (const forgetDate of [false, true]) {
    if (forgetDate) store.removeItem('cadence.activeSavedAt.v1');
    const mixed = readOpenPage({ writings: [old], deleted: {} }, store);
    assert.deepEqual([mixed.lyrics, mixed.activeSavedId], ['something else', null]);
  }
});
