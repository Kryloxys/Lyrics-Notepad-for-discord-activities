import test from 'node:test';
import assert from 'node:assert/strict';
import type { SavedWriting } from '../phonetics/storage';
import {
  libraryFingerprint,
  mergeLibraries,
  parseLibrary,
  serializeLibrary,
} from './library';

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

test('merge keeps writings from both devices and newest edit wins', () => {
  const local = {
    writings: [writing('a', 100, 'local a'), writing('b', 300, 'local b')],
    deleted: {},
  };
  const remote = {
    writings: [writing('a', 200, 'remote a'), writing('b', 250, 'remote b'), writing('c', 50)],
    deleted: {},
  };

  const merged = mergeLibraries(local, remote);
  const byId = Object.fromEntries(merged.writings.map((w) => [w.id, w.lyrics]));

  assert.deepEqual(byId, { a: 'remote a', b: 'local b', c: 'lyrics c' });
  assert.deepEqual(merged.remoteWonIds.sort(), ['a', 'c']);
  assert.deepEqual(merged.removedIds, []);
  assert.equal(merged.localChanged, true);
  assert.equal(merged.remoteChanged, true);
  // Sorted newest first, like the local library.
  assert.deepEqual(merged.writings.map((w) => w.id), ['b', 'a', 'c']);
});

test('deletions propagate and are not resurrected by stale copies', () => {
  const local = { writings: [writing('a', 100), writing('b', 100)], deleted: {} };
  const remote = { writings: [writing('b', 100)], deleted: { a: 150 } };

  const merged = mergeLibraries(local, remote);
  assert.deepEqual(merged.writings.map((w) => w.id), ['b']);
  assert.deepEqual(merged.removedIds, ['a']);
  assert.deepEqual(merged.deleted, { a: 150 });

  // A device that deleted locally pushes the tombstone to Drive.
  const back = mergeLibraries(
    { writings: [writing('b', 100)], deleted: { a: 150 } },
    { writings: [writing('a', 100), writing('b', 100)], deleted: {} }
  );
  assert.deepEqual(back.writings.map((w) => w.id), ['b']);
  assert.equal(back.localChanged, false);
  assert.equal(back.remoteChanged, true);
});

test('an edit made after a deletion elsewhere wins and clears the tombstone', () => {
  const merged = mergeLibraries(
    { writings: [writing('a', 500, 'edited later')], deleted: {} },
    { writings: [], deleted: { a: 400 } }
  );
  assert.deepEqual(merged.writings.map((w) => w.lyrics), ['edited later']);
  assert.deepEqual(merged.deleted, {});
});

test('identical libraries need no upload regardless of key order', () => {
  const a = writing('a', 100);
  const reordered = JSON.parse(
    JSON.stringify({
      updatedAt: a.updatedAt,
      suppressedHighlights: [],
      manualHighlights: [],
      autoHighlightsEnabled: true,
      filterStopwords: true,
      mode: 'internal',
      lyrics: a.lyrics,
      title: a.title,
      id: a.id,
    })
  ) as SavedWriting;

  const merged = mergeLibraries({ writings: [a], deleted: {} }, { writings: [reordered], deleted: {} });
  assert.equal(merged.localChanged, false);
  assert.equal(merged.remoteChanged, false);
  assert.deepEqual(merged.remoteWonIds, []);
  assert.equal(
    libraryFingerprint({ writings: [a], deleted: {} }),
    libraryFingerprint({ writings: [reordered], deleted: {} })
  );
});

test('library files round-trip and hostile content is sanitised', () => {
  const library = {
    writings: [
      {
        ...writing('a', 100),
        manualHighlights: [
          { id: 'm1', lineNumber: 1, startColumn: 1, endColumn: 4, text: 'one', colorIndex: 2 },
        ],
      },
    ],
    deleted: { gone: 50 },
  };
  const parsed = parseLibrary(serializeLibrary(library, 999));
  assert.deepEqual(parsed, library);

  const hostile = parseLibrary(
    JSON.stringify({
      format: 'cadence-library-v1',
      writings: [
        { ...writing('ok', 1), extra: '<script>' },
        { id: 'missing-lyrics', updatedAt: 1 },
        { lyrics: 'missing id', updatedAt: 1 },
        writing('ok', 2),
      ],
      deleted: { x: 'not a number', y: 5 },
    })
  );
  assert.ok(hostile);
  assert.equal(hostile.writings.length, 1);
  assert.equal('extra' in hostile.writings[0], false);
  assert.deepEqual(hostile.deleted, { y: 5 });

  assert.equal(parseLibrary('not json'), null);
  assert.equal(parseLibrary(JSON.stringify({ format: 'other', writings: [] })), null);
});
