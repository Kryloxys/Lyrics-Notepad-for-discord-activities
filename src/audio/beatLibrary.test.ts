import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { beatIdFor, getSavedBeat, listSavedBeats, removeSavedBeat, saveBeat } from './beatLibrary';

function fakeFile(name: string, bytes: number[]): Blob & { name: string } {
  return Object.assign(new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' }), { name });
}

test('saved beats can be stored, listed, reopened and removed', async () => {
  const idb = new IDBFactory();
  assert.deepEqual(await listSavedBeats(idb), []);

  const a = await saveBeat(fakeFile('loop.mp3', [1, 2, 3]), { bpm: 92, key: 'C Minor' }, idb);
  await new Promise((r) => setTimeout(r, 2));
  await saveBeat(fakeFile('drill.wav', [4, 5]), { bpm: null, key: null }, idb);
  // Saving the same file again keeps one copy (and moves it to the top)
  await new Promise((r) => setTimeout(r, 2));
  await saveBeat(fakeFile('loop.mp3', [1, 2, 3]), { bpm: 92, key: 'C Minor' }, idb);

  const list = await listSavedBeats(idb);
  assert.deepEqual(list.map((b) => b.name), ['loop.mp3', 'drill.wav']);
  assert.equal(a.id, beatIdFor('loop.mp3', 3));
  assert.equal(list[0].bpm, 92);
  assert.ok(!('blob' in list[0]));

  const opened = await getSavedBeat(a.id, idb);
  assert.ok(opened);
  assert.deepEqual([...new Uint8Array(await opened!.blob.arrayBuffer())], [1, 2, 3]);

  await removeSavedBeat(a.id, idb);
  assert.deepEqual((await listSavedBeats(idb)).map((b) => b.name), ['drill.wav']);
  assert.equal(await getSavedBeat(a.id, idb), null);
});
