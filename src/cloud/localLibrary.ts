import type { SavedWriting } from '../phonetics/storage';
import {
  mergeLibraries,
  samePage,
  sanitizeLibrary,
  type LibrarySnapshot,
  type PageContent,
} from './library';

/**
 * The saved writings and the open page, as kept in this browser. Every open tab
 * shares them, so each tab merges its changes in instead of replacing the lot.
 */

export type LocalStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY_WRITINGS = 'cadence.savedWritings.v1';
const KEY_DELETED = 'cadence.deletedWritings.v1';
const KEY_LYRICS = 'cadence.lyrics.v1';
const KEY_MANUAL = 'cadence.manualHighlights.v1';
const KEY_SUPPRESSED = 'cadence.suppressedHighlights.v1';
const KEY_AUTO = 'cadence.autoHighlights.v1';
const KEY_OPEN_ID = 'cadence.activeSavedId.v1';
/** `updatedAt` of the open writing when the page was stored. */
const KEY_OPEN_AT = 'cadence.activeSavedAt.v1';

/** Looks up localStorage on each use, because even that throws when it is blocked. */
const browserStore: LocalStore = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
};

function readRaw(store: LocalStore, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function readJson(store: LocalStore, key: string): unknown {
  try {
    return JSON.parse(readRaw(store, key) ?? 'null');
  } catch {
    return null;
  }
}

/** Reads the stored library. Missing or damaged parts count as empty. */
export function readLocalLibrary(store: LocalStore = browserStore): LibrarySnapshot {
  const { writings, deleted } = sanitizeLibrary(
    readJson(store, KEY_WRITINGS),
    readJson(store, KEY_DELETED)
  );
  // Another tab may be halfway through storing its changes, with a writing still
  // listed that is already marked as deleted.
  const live = writings.filter((w) => !(deleted[w.id] >= w.updatedAt));
  for (const w of live) delete deleted[w.id];
  return { writings: live, deleted };
}

/**
 * Merges this tab's library with the stored one, and stores the result if this
 * tab had anything newer. Returns `mine` itself when storage had nothing new.
 *
 * On equal timestamps the stored version wins in every tab. That way a tab never
 * answers another tab's version with its own, which could go on forever.
 */
export function saveLocalLibrary(
  mine: LibrarySnapshot,
  store: LocalStore = browserStore
): LibrarySnapshot {
  const merged = mergeLibraries(readLocalLibrary(store), mine);
  if (merged.localChanged) {
    try {
      // Deletions first, so no tab sees a writing disappear without knowing why
      store.setItem(KEY_DELETED, JSON.stringify(merged.deleted));
      store.setItem(KEY_WRITINGS, JSON.stringify(merged.writings));
    } catch {
      // Storage full or blocked: this tab still has everything
    }
  }
  return merged.remoteChanged ? { writings: merged.writings, deleted: merged.deleted } : mine;
}

/**
 * Takes in what other tabs stored. Does nothing if the library is gone from
 * storage, so data that someone erased is not put back.
 */
export function pullLocalLibrary(
  mine: LibrarySnapshot,
  store: LocalStore = browserStore
): LibrarySnapshot {
  return readRaw(store, KEY_WRITINGS) === null ? mine : saveLocalLibrary(mine, store);
}

/** Whether a `storage` event is about the library. The key is null when all is erased. */
export function isLibraryKey(key: string | null): boolean {
  return key === KEY_WRITINGS || key === KEY_DELETED;
}

export interface OpenPage extends PageContent {
  activeSavedId: string | null;
}

/** Stores the page with the ID of its writing. Kept as one set, so they always match. */
export function writeOpenPage(
  page: Omit<OpenPage, 'mode' | 'filterStopwords'>,
  openWriting: SavedWriting | null,
  store: LocalStore = browserStore
): void {
  try {
    store.setItem(KEY_LYRICS, page.lyrics);
    store.setItem(KEY_MANUAL, JSON.stringify(page.manualHighlights));
    store.setItem(KEY_SUPPRESSED, JSON.stringify(page.suppressedHighlights));
    store.setItem(KEY_AUTO, page.autoHighlightsEnabled ? 'true' : 'false');
    if (openWriting) {
      store.setItem(KEY_OPEN_ID, openWriting.id);
      store.setItem(KEY_OPEN_AT, String(openWriting.updatedAt));
    } else {
      store.removeItem(KEY_OPEN_ID);
      store.removeItem(KEY_OPEN_AT);
    }
  } catch {
    // Storage full or blocked
  }
}

/** The page to start with. */
export function readOpenPage(
  library: LibrarySnapshot,
  store: LocalStore = browserStore
): OpenPage {
  const manual = readJson(store, KEY_MANUAL);
  const suppressed = readJson(store, KEY_SUPPRESSED);
  const id = readRaw(store, KEY_OPEN_ID);
  const open = library.writings.find((w) => w.id === id);
  const page: PageContent = {
    lyrics: readRaw(store, KEY_LYRICS) ?? '',
    mode: open?.mode ?? 'internal',
    filterStopwords: open?.filterStopwords ?? true,
    autoHighlightsEnabled: readRaw(store, KEY_AUTO) !== 'false',
    manualHighlights: Array.isArray(manual) ? manual : [],
    suppressedHighlights: Array.isArray(suppressed) ? suppressed : [],
  };
  if (!open) return { ...page, activeSavedId: null };
  if (samePage(page, open)) return { ...page, activeSavedId: open.id };

  const storedAt = Number(readRaw(store, KEY_OPEN_AT) ?? NaN);
  if (open.updatedAt > storedAt) {
    // Changed since, by another tab or device: show that version
    const { lyrics, mode, filterStopwords } = open;
    const { autoHighlightsEnabled, manualHighlights, suppressedHighlights } = open;
    return {
      lyrics,
      mode,
      filterStopwords,
      autoHighlightsEnabled,
      manualHighlights,
      suppressedHighlights,
      activeSavedId: open.id,
    };
  }
  // These lyrics belong to something else. Keep both: the writing as it is, and
  // the lyrics as an unsaved page.
  return { ...page, activeSavedId: null };
}
