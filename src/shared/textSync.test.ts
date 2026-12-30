import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import {
  applyLocalChanges,
  caretPastHashLines,
  fromSharedSelection,
  remoteChanges,
  toSharedSelection,
} from './textSync';
import { cleanName, MAX_NAME_LENGTH, readGuestName, roomNameFor } from './room';

function textWith(value: string) {
  const text = new Y.Doc().getText('lyrics');
  text.insert(0, value);
  return text;
}

test('several edits at once use offsets from before the edit', () => {
  const text = textWith('one two three');
  applyLocalChanges(text, [
    { rangeOffset: 0, rangeLength: 3, text: '1' },
    { rangeOffset: 8, rangeLength: 5, text: '3\r\n' },
  ], 'me');
  assert.equal(text.toString(), '1 two 3\n');
});

test('replaying shared changes one by one gives the same text', () => {
  const text = textWith('alpha beta gamma');
  let copy = text.toString();
  text.observe((event) => {
    for (const c of remoteChanges(event.delta)) {
      copy = copy.slice(0, c.rangeOffset) + c.text + copy.slice(c.rangeOffset + c.rangeLength);
    }
  });
  text.doc!.transact(() => {
    text.delete(0, 6);
    text.insert(5, '🔥');
    text.insert(text.length, '\nend');
  });
  assert.equal(copy, text.toString());
});

test('a caret stays with its word when others edit around it', () => {
  const text = textWith('hello world');
  const caret = toSharedSelection(text, 5, 5);
  const word = toSharedSelection(text, 11, 6);
  text.insert(5, ' big');
  text.insert(0, '>> ');
  assert.deepEqual(fromSharedSelection(text, caret), { anchor: 8, head: 8 });
  const selected = fromSharedSelection(text, word)!;
  assert.equal(text.toString().slice(selected.head, selected.anchor), 'world');
});

test('carets at the very start and end survive, and bad data is refused', () => {
  const text = textWith('abc');
  assert.deepEqual(fromSharedSelection(text, toSharedSelection(text, 0, 3)), { anchor: 0, head: 3 });
  assert.deepEqual(fromSharedSelection(text, toSharedSelection(text, 0, 0)), { anchor: 0, head: 0 });
  for (const bad of [null, 'x', {}, { anchor: 1, head: {} }]) {
    assert.equal(fromSharedSelection(text, bad), null);
  }
});

test('a caret where someone puts # lines ends up after them', () => {
  const insert = (rangeOffset: number, text: string) => ({ rangeOffset, rangeLength: 0, text });
  const list = '#use-words [a, b]';
  assert.equal(caretPastHashLines(0, [insert(0, `${list}\n`)]), list.length + 1);
  assert.equal(caretPastHashLines(0, [insert(0, `${list}\nOne`)]), list.length + 1);
  // Replacing the list a caret was on
  assert.equal(
    caretPastHashLines(4, [{ rangeOffset: 4, rangeLength: 9, text: '' }, insert(4, list)]),
    4 + list.length
  );
  assert.equal(caretPastHashLines(3, [insert(0, `${list}\n`)]), 3);
  assert.equal(caretPastHashLines(0, [insert(0, 'Hello\n')]), 0);
  // A topic and words put in together, and the other tags
  const both = `#topic [x]\n${list}\n`;
  assert.equal(caretPastHashLines(0, [insert(0, both)]), both.length);
  assert.equal(caretPastHashLines(0, [insert(0, '#note one\n#bars 4')]), '#note one\n#bars 4'.length);
  // A list put in under the line the caret is on
  assert.equal(caretPastHashLines(10, [insert(10, `\n${list}`)]), 10);
});

test('undo only affects your own edits', () => {
  const text = textWith('');
  const undo = new Y.UndoManager(text, { trackedOrigins: new Set(['me']) });
  applyLocalChanges(text, [{ rangeOffset: 0, rangeLength: 0, text: 'mine' }], 'me');
  applyLocalChanges(text, [{ rangeOffset: 4, rangeLength: 0, text: ' theirs' }], 'them');
  undo.undo();
  assert.equal(text.toString(), ' theirs');
});

test('names are trimmed, limited and free of hidden characters', () => {
  assert.equal(cleanName('  MC\n\u202E  Test\u0000 '), 'MC Test');
  assert.equal(Array.from(cleanName('🔥'.repeat(80))).length, MAX_NAME_LENGTH);
  assert.equal(cleanName({ evil: true }), '');
  assert.match(readGuestName(undefined), /^Rhymer \d\d$/);
});

test('the same Activity always gives the same room, without revealing its ID', async () => {
  const room = await roomNameFor('i-123-gc-456');
  assert.equal(room, await roomNameFor('i-123-gc-456'));
  assert.notEqual(room, await roomNameFor('i-124-gc-456'));
  assert.match(room, /^pad-[0-9a-f]{40}$/);
});
