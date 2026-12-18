/**
 * Saved beats: audio files the user keeps in the browser (IndexedDB) so they
 * can pick them again later without re-importing. Nothing leaves the device.
 */

export interface SavedBeatMeta {
  id: string;
  name: string;
  size: number;
  type: string;
  savedAt: number;
  bpm: number | null;
  key: string | null;
}

export interface SavedBeat extends SavedBeatMeta {
  blob: Blob;
}

const DB_NAME = 'cadence-beats';
const STORE = 'beats';

function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the saved beats store'));
  });
}

function run<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
  factory?: IDBFactory
): Promise<T> {
  return openDb(factory).then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        let result: T;
        req.onsuccess = () => {
          result = req.result;
        };
        tx.oncomplete = () => {
          db.close();
          resolve(result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error ?? req.error ?? new Error('Saved beats storage failed'));
        };
      })
  );
}

/** Identifies a file by name and size, so saving the same file twice keeps one copy. */
export function beatIdFor(name: string, size: number): string {
  return `${name}::${size}`;
}

export async function listSavedBeats(factory?: IDBFactory): Promise<SavedBeatMeta[]> {
  const all = await run<SavedBeat[]>('readonly', (s) => s.getAll() as IDBRequest<SavedBeat[]>, factory);
  return all
    .map(({ blob: _blob, ...meta }) => meta)
    .sort((a, b) => b.savedAt - a.savedAt);
}

export async function getSavedBeat(id: string, factory?: IDBFactory): Promise<SavedBeat | null> {
  const beat = await run<SavedBeat | undefined>('readonly', (s) => s.get(id) as IDBRequest<SavedBeat | undefined>, factory);
  return beat ?? null;
}

export async function saveBeat(
  file: Blob & { name: string },
  analysis: { bpm: number | null; key: string | null },
  factory?: IDBFactory
): Promise<SavedBeatMeta> {
  const beat: SavedBeat = {
    id: beatIdFor(file.name, file.size),
    name: file.name,
    size: file.size,
    type: file.type,
    savedAt: Date.now(),
    bpm: analysis.bpm,
    key: analysis.key,
    blob: file,
  };
  await run('readwrite', (s) => s.put(beat), factory);
  // Ask the browser not to clear saved beats under storage pressure
  void navigator.storage?.persist?.().catch(() => {});
  const { blob: _blob, ...meta } = beat;
  return meta;
}

export async function removeSavedBeat(id: string, factory?: IDBFactory): Promise<void> {
  await run('readwrite', (s) => s.delete(id), factory);
}
