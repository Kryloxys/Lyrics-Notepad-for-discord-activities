import { sanitizeStoredWriting, type SavedWriting } from '../phonetics/storage';

/**
 * The saved-writings library as it is synced between devices.
 *
 * Conflict rule: per writing, the version with the newest `updatedAt` wins.
 * Deletions are kept as tombstones (`deleted[id] = deletedAt`) so a writing
 * removed on one device is not resurrected by another device's stale copy.
 */

export const LIBRARY_FORMAT = 'cadence-library-v1';

export type DeletedWritings = Record<string, number>;

export interface LibrarySnapshot {
  writings: SavedWriting[];
  deleted: DeletedWritings;
}

export interface CloudLibraryFile extends LibrarySnapshot {
  format: typeof LIBRARY_FORMAT;
  updatedAt: number;
}

export interface MergeResult extends LibrarySnapshot {
  /** Ids whose version in `remote` replaced (or added to) the local one. */
  remoteWonIds: string[];
  /** Ids present locally that the merge removed (deleted elsewhere). */
  removedIds: string[];
  /** The merged library differs from `local`. */
  localChanged: boolean;
  /** The merged library differs from `remote` and should be uploaded. */
  remoteChanged: boolean;
}

/** What the editor shows of a writing. */
export type PageContent = Omit<SavedWriting, 'id' | 'title' | 'updatedAt'>;

function canonicalPage(w: PageContent) {
  return [
    w.lyrics,
    w.mode,
    w.filterStopwords,
    w.autoHighlightsEnabled,
    w.manualHighlights.map((m) => [
      m.id,
      m.lineNumber,
      m.startColumn,
      m.endColumn,
      m.text,
      m.colorIndex,
    ]),
    w.suppressedHighlights.map((s) => [
      s.id,
      s.lineNumber,
      s.startColumn,
      s.endColumn,
      s.text,
    ]),
  ];
}

/** Whether two pages show the same, whatever their title or date. */
export function samePage(a: PageContent, b: PageContent): boolean {
  return JSON.stringify(canonicalPage(a)) === JSON.stringify(canonicalPage(b));
}

/** Stable representation of a writing, independent of object key order. */
function canonicalWriting(w: SavedWriting) {
  return [w.id, w.title, ...canonicalPage(w), w.updatedAt];
}

function writingKey(w: SavedWriting): string {
  return JSON.stringify(canonicalWriting(w));
}

/** Fingerprint used to tell whether two libraries hold the same data. */
export function libraryFingerprint(library: LibrarySnapshot): string {
  const writings = [...library.writings]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(canonicalWriting);
  const deleted = Object.keys(library.deleted)
    .sort()
    .map((id) => [id, library.deleted[id]]);
  return JSON.stringify({ writings, deleted });
}

export function mergeLibraries(
  local: LibrarySnapshot,
  remote: LibrarySnapshot
): MergeResult {
  const deleted: DeletedWritings = { ...local.deleted };
  for (const [id, at] of Object.entries(remote.deleted)) {
    deleted[id] = Math.max(deleted[id] ?? 0, at);
  }

  const localById = new Map(local.writings.map((w) => [w.id, w]));
  const remoteById = new Map(remote.writings.map((w) => [w.id, w]));
  const ids = new Set([...localById.keys(), ...remoteById.keys()]);

  const writings: SavedWriting[] = [];
  const remoteWonIds: string[] = [];
  const removedIds: string[] = [];

  for (const id of ids) {
    const mine = localById.get(id);
    const theirs = remoteById.get(id);
    // Newest edit wins; on a timestamp tie keep the local copy.
    const winner =
      mine && theirs ? (theirs.updatedAt > mine.updatedAt ? theirs : mine) : (mine ?? theirs)!;

    const deletedAt = deleted[id];
    if (deletedAt !== undefined && deletedAt >= winner.updatedAt) {
      if (mine) removedIds.push(id);
      continue;
    }
    if (deletedAt !== undefined) {
      // Edited after it was deleted elsewhere: the edit wins, so drop the tombstone.
      delete deleted[id];
    }

    writings.push(winner);
    if (winner === theirs && (!mine || writingKey(mine) !== writingKey(theirs))) {
      remoteWonIds.push(id);
    }
  }

  writings.sort((a, b) => b.updatedAt - a.updatedAt);

  const merged: LibrarySnapshot = { writings, deleted };
  const mergedFingerprint = libraryFingerprint(merged);

  return {
    writings,
    deleted,
    remoteWonIds,
    removedIds,
    localChanged: mergedFingerprint !== libraryFingerprint(local),
    remoteChanged: mergedFingerprint !== libraryFingerprint(remote),
  };
}

export function serializeLibrary(library: LibrarySnapshot, now = Date.now()): string {
  const file: CloudLibraryFile = {
    format: LIBRARY_FORMAT,
    updatedAt: now,
    writings: library.writings,
    deleted: library.deleted,
  };
  return JSON.stringify(file);
}

/** Keeps only well-formed writings and deletions. Anything else is left out. */
export function sanitizeLibrary(rawWritings: unknown, rawDeleted: unknown): LibrarySnapshot {
  const seen = new Set<string>();
  const writings: SavedWriting[] = [];
  for (const item of Array.isArray(rawWritings) ? rawWritings : []) {
    const writing = sanitizeStoredWriting(item);
    if (writing && !seen.has(writing.id)) {
      seen.add(writing.id);
      writings.push(writing);
    }
  }

  const deleted: DeletedWritings = {};
  if (rawDeleted && typeof rawDeleted === 'object' && !Array.isArray(rawDeleted)) {
    for (const [id, at] of Object.entries(rawDeleted as Record<string, unknown>)) {
      if (id === '__proto__') continue;
      if (typeof at === 'number' && Number.isFinite(at)) deleted[id] = at;
    }
  }

  return { writings, deleted };
}

/** Parses and validates a library file. Returns null when it is not one. */
export function parseLibrary(raw: string): LibrarySnapshot | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  if (record.format !== LIBRARY_FORMAT || !Array.isArray(record.writings)) {
    return null;
  }

  return sanitizeLibrary(record.writings, record.deleted);
}
