import test from 'node:test';
import assert from 'node:assert/strict';
import { isUseWordsLine, placeUseWords, readUseWords, stripUseWords } from './useWords';

/** Each listed word as it stands at its columns in the text, with a tick if used. */
function read(text: string): string[] {
  const lines = text.split('\n');
  return readUseWords(text).map(
    (w) => lines[w.lineNumber - 1].slice(w.startColumn - 1, w.endColumn - 1) + (w.used ? ' ✓' : '')
  );
}

/** The text after the button has written its line. */
function place(text: string, words: string[]): string {
  const edit = placeUseWords(text, words);
  const lines = text.split('\n');
  lines[edit.lineNumber - 1] = edit.text + lines[edit.lineNumber - 1].slice(edit.endColumn - 1);
  return lines.join('\n');
}

test('only lines that start with the #use-words tag are lists', () => {
  assert.ok(isUseWordsLine('#use-words [a, b]'));
  assert.ok(isUseWordsLine('  #Use-Words a b'));
  assert.ok(isUseWordsLine('#use-words'));
  assert.ok(isUseWordsLine('#use-words[a]'));
  assert.ok(!isUseWordsLine('#use-wordsmith'));
  assert.ok(!isUseWordsLine('#use-words-later'));
  assert.ok(!isUseWordsLine('# a comment'));
  assert.ok(!isUseWordsLine('I said #use-words'));
});

test('lists are read with or without brackets and commas', () => {
  assert.deepEqual(read('#use-words [shield, noodles, referee]'), ['shield', 'noodles', 'referee']);
  assert.deepEqual(read('#use-words shield, noodles'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words shield noodles'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words [shield noodles]'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words [shield,, noodles'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words: "shield", noodles!'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words [shield, noodles] for later'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words []'), []);
  assert.deepEqual(read('shield and noodles'), []);
});

test('words are given with their line and 1-based columns', () => {
  assert.deepEqual(readUseWords('Raise your shield\n#use-words [shield, a]'), [
    { lineNumber: 2, startColumn: 13, endColumn: 19, used: true },
    { lineNumber: 2, startColumn: 21, endColumn: 22, used: false },
  ]);
});

test('a word is used when a whole word in the lyrics matches, ignoring capitals', () => {
  assert.deepEqual(read('#use-words [shield, noodles]\nMy SHIELD, a noodle'), ['shield ✓', 'noodles']);
  assert.deepEqual(read('#use-words [Shield]\n(shield)'), ['Shield ✓']);
  assert.deepEqual(read('#use-words [shield]\nshielded, windshield'), ['shield']);
  assert.deepEqual(read("#use-words [don't, can]\ndon’t say I can't"), ["don't ✓", 'can']);
  assert.deepEqual(read("#use-words [shield]\n'shield'"), ['shield ✓']);
});

test('dealt words with a space or an accent work too', () => {
  const list = '#use-words [ferris wheel, jalapeño]\n';
  assert.deepEqual(read(`${list}Ferris said wheel\nferris\nwheel`), ['ferris wheel', 'jalapeño']);
  assert.deepEqual(read(`${list}on the Ferris  wheel`), ['ferris wheel ✓', 'jalapeño']);
  assert.deepEqual(read(`${list}a jalapeño`), ['ferris wheel', 'jalapeño ✓']);
  assert.deepEqual(read(`${list}a jalapeno`), ['ferris wheel', 'jalapeño ✓']);
});

test('lists and section headers do not count as lyrics', () => {
  assert.deepEqual(read('#use-words [shield]\n#use-words [shield]\n[Shield]'), ['shield', 'shield']);
  assert.deepEqual(read('#use-words [shield]\n# shield'), ['shield ✓']);
});

test('the button adds a line at the top, or replaces the first list', () => {
  const words = ['shield', 'ferris wheel'];
  const line = '#use-words [shield, ferris wheel]';
  assert.equal(place('', words), `${line}\n`);
  assert.equal(place('One\nTwo', words), `${line}\nOne\nTwo`);
  assert.equal(place(place('One', ['old']), words), `${line}\nOne`);
  assert.equal(place('One\n  #use-words a b\nTwo\n#use-words c', words), `One\n${line}\nTwo\n#use-words c`);
});

test('stripUseWords removes only the lists', () => {
  assert.equal(stripUseWords('#use-words [a]\nOne\n\nTwo'), 'One\n\nTwo');
  assert.equal(stripUseWords('One\n#use-words [a]\n# Two\n#use-words b'), 'One\n# Two');
  assert.equal(stripUseWords('#use-words [a]\r\nOne\r\nTwo'), 'One\r\nTwo');
  assert.equal(stripUseWords('One\r\nTwo\n'), 'One\r\nTwo\n');
  assert.equal(stripUseWords('#use-words [a]'), '');
});
