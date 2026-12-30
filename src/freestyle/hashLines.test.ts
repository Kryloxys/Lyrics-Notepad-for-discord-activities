import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HASH_TAGS,
  isHashLine,
  placePrompt,
  readBarCount,
  readHashMarks,
  readSyllableRange,
  stripHashLines,
  syllableVerdict,
} from './hashLines';

const TICKS: Record<string, string> = { todo: '', done: ' ✓', avoid: ' ✗', topic: ' (topic)', note: ' (note)' };

/** Each marked stretch of text, with a sign for how it is marked. */
function read(text: string, rhymeWith?: Map<string, boolean>): string[] {
  const lines = text.split('\n');
  return readHashMarks(text, rhymeWith).map(
    (m) => lines[m.lineNumber - 1].slice(m.startColumn - 1, m.endColumn - 1) + TICKS[m.kind]
  );
}

/** The text after the button has written its lines. */
function place(text: string, topic: string, words: string[]): string {
  const lines = text.split('\n');
  for (const edit of placePrompt(text, topic, words)) {
    const line = lines[edit.lineNumber - 1];
    lines[edit.lineNumber - 1] =
      line.slice(0, edit.startColumn - 1) + edit.text + line.slice(edit.endColumn - 1);
  }
  return lines.join('\n');
}

test('only lines that start with one of the tags are # lines', () => {
  assert.deepEqual(
    HASH_TAGS.map(({ tag }) => tag),
    ['use-words', 'avoid-words', 'rhyme-with', 'topic', 'bars', 'syllables', 'note']
  );
  for (const { tag } of HASH_TAGS) {
    assert.ok(isHashLine(`#${tag} [a, b]`));
    assert.ok(isHashLine(`  #${tag.toUpperCase()} a b`));
    assert.ok(isHashLine(`#${tag}`));
    assert.ok(isHashLine(`#${tag}[a]`));
    assert.ok(isHashLine(`#${tag}: a`));
    assert.ok(!isHashLine(`#${tag}mith`));
    assert.ok(!isHashLine(`#${tag}é`));
    assert.ok(!isHashLine(`#${tag}-later`));
    assert.ok(!isHashLine(`I said #${tag}`));
    assert.ok(!isHashLine(`# ${tag}`));
  }
  assert.ok(!isHashLine('# a comment'));
  assert.ok(!isHashLine('#blessed'));
  assert.ok(!isHashLine(''));
});

test('reads the words with or without brackets and commas', () => {
  assert.deepEqual(read('#use-words [shield, noodles, referee]'), ['shield', 'noodles', 'referee']);
  assert.deepEqual(read('#use-words shield, noodles'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words shield noodles'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words [shield noodles]'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words [shield,, noodles'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words: "shield", noodles!'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words [shield, noodles] for later'), ['shield', 'noodles']);
  assert.deepEqual(read('#use-words []'), []);
  assert.deepEqual(read('shield\nnoodles'), []);
});

test('columns are those of the text itself', () => {
  assert.deepEqual(readHashMarks('Raise your shield\n#use-words [shield, a]'), [
    { lineNumber: 2, startColumn: 13, endColumn: 19, kind: 'done' },
    { lineNumber: 2, startColumn: 21, endColumn: 22, kind: 'todo' },
  ]);
});

test('a word is used when the lyrics have it as a whole word', () => {
  assert.deepEqual(read('#use-words [shield, noodles]\nMy SHIELD, a noodle'), ['shield ✓', 'noodles']);
  assert.deepEqual(read('#use-words [Shield]\n(shield)'), ['Shield ✓']);
  assert.deepEqual(read('#use-words [shield]\nshielded, windshield'), ['shield']);
  assert.deepEqual(read("#use-words [don't, can]\ndon’t say I can't"), ["don't ✓", 'can']);
  assert.deepEqual(read("#use-words [shield]\n'shield'"), ['shield ✓']);
});

test('entries of several words and accented words are found', () => {
  const list = '#use-words [ferris wheel, jalapeño]\n';
  assert.deepEqual(read(`${list}Ferris  wheel, hot jalapeno`), ['ferris wheel ✓', 'jalapeño ✓']);
  assert.deepEqual(read(`${list}wheel of ferris\njalapen\u0303o`), ['ferris wheel', 'jalapeño ✓']);
  assert.deepEqual(read('#use-words [über, mañana]\nUBER'), ['über ✓', 'mañana']);
});

test('the lists, the other # lines and section headers do not count as lyrics', () => {
  assert.deepEqual(read('#use-words [shield]\n#use-words [shield]\n[Shield]'), ['shield', 'shield']);
  assert.deepEqual(
    read('#use-words [shield]\n#avoid-words [shield]\n#topic\n#bars shield\n#rhyme-with shield'),
    ['shield']
  );
  assert.deepEqual(read('#use-words [shield]\n# shield'), ['shield ✓']);
  assert.deepEqual(read('#use-words [shield]\n#shields shield'), ['shield ✓']);
});

test('#avoid-words marks the word in the list and wherever the lyrics use it', () => {
  assert.deepEqual(read('#avoid-words [money, baby]\nNo cash here'), []);
  assert.deepEqual(readHashMarks('#avoid-words [money, baby]\nMoney, moneybag\n[Money]\nmy money'), [
    { lineNumber: 1, startColumn: 15, endColumn: 20, kind: 'avoid' },
    { lineNumber: 2, startColumn: 1, endColumn: 6, kind: 'avoid' },
    { lineNumber: 4, startColumn: 4, endColumn: 9, kind: 'avoid' },
  ]);
  assert.deepEqual(read('#avoid-words ferris wheel, jalapeño\nA Ferris -  wheel. jalapen\u0303o!'), [
    'ferris wheel ✗',
    'Ferris -  wheel ✗',
    'jalapeño ✗',
    'jalapen\u0303o ✗',
  ]);
  assert.deepEqual(read("#avoid-words [don't]\nI don’t, don’ts"), ["don't ✗", 'don’t ✗']);
  // Every list of the same kind applies
  assert.deepEqual(read('#avoid-words a\nb\n#avoid-words b'), ['b ✗', 'b ✗']);
});

test('#rhyme-with waits for an answer, which goes by word', () => {
  const list = '#rhyme-with [Night, jalapeño, ferris wheel]';
  assert.deepEqual(read(`${list}\nlight`), []);
  const answer = new Map([['night', true], ['jalapeno', false]]);
  assert.deepEqual(read(list, answer), ['Night ✓', 'jalapeño']);
  // An answer from before an edit still marks the right columns
  assert.deepEqual(read(`One\n #rhyme-with gold night`, answer), ['night ✓']);
});

test('#topic is a label, and commas in it are plain text', () => {
  assert.deepEqual(read('#topic [Mirror, mirror]'), ['Mirror, mirror (topic)']);
  assert.deepEqual(read('#topic: Fame and its price  '), ['Fame and its price (topic)']);
  assert.deepEqual(read('#topic [ The [big] one ]'), ['The [big] one (topic)']);
  assert.deepEqual(read('#topic The [big] one'), ['The [big] one (topic)']);
  assert.deepEqual(read('#topic []\n#topic'), []);
});

test('#note is grey from start to end', () => {
  assert.deepEqual(read('One\n #note [fix the hook, later]'), [' #note [fix the hook, later] (note)']);
});

test('#bars counts lyric lines that are not empty', () => {
  const verse = '[Verse]\nOne\n\n  \nTwo\n#hashtag three\n#note four';
  assert.deepEqual(readBarCount(`#bars [16]\n${verse}`), { lineNumber: 1, count: 3, target: 16 });
  assert.deepEqual(readBarCount(`${verse}\n#Bars 3`), { lineNumber: 8, count: 3, target: 3 });
  assert.deepEqual(readBarCount('#bars [16] for the hook'), { lineNumber: 1, count: 0, target: 16 });
  assert.equal(readBarCount(verse), null);
});

test('#bars ignores targets that make no sense, and the first valid one applies', () => {
  for (const bad of ['', '[]', '[0]', '[-4]', '[1.5]', '[lots]', '[8-10]', '[1e3]', '16 32']) {
    assert.equal(readBarCount(`#bars ${bad}\nOne`), null, bad);
  }
  assert.deepEqual(readBarCount('#bars [x]\n#bars [8]\n#bars [4]'), { lineNumber: 2, count: 0, target: 8 });
});

test('#syllables takes a range or one number, and the first valid one applies', () => {
  const range = (text: string) => readSyllableRange(text.split('\n'));
  assert.deepEqual(range('#syllables [8-10]'), { min: 8, max: 10 });
  assert.deepEqual(range('#syllables 8 – 10'), { min: 8, max: 10 });
  assert.deepEqual(range('#syllables: 9'), { min: 9, max: 9 });
  assert.deepEqual(range('#syllables [x]\n#syllables [7]\n#syllables [4]'), { min: 7, max: 7 });
  for (const bad of ['', '[]', '[0]', '[10-8]', '[-8]', '[8-]', '[8-10-12]', '[8.5]', '[a-b]']) {
    assert.equal(range(`#syllables ${bad}`), null, bad);
  }
  assert.equal(range('eight syllables'), null);
});

test('a line can be too short or too long', () => {
  const verdicts = [7, 8, 10, 11].map((n) => syllableVerdict({ min: 8, max: 10 }, n));
  assert.deepEqual(verdicts, ['too short', null, null, 'too long']);
});

test('placePrompt puts the topic and the words at the top', () => {
  const words = ['shield', 'ferris wheel'];
  const topic = '#topic [Mirror, mirror]';
  const list = '#use-words [shield, ferris wheel]';
  const put = (text: string) => place(text, 'Mirror, mirror', words);
  assert.equal(put(''), `${topic}\n${list}\n`);
  assert.equal(put('One\nTwo'), `${topic}\n${list}\nOne\nTwo`);
  // Over the first of each, where they stand
  assert.equal(
    put('One\n  #use-words a b\nTwo\n#topic x\n#use-words c\n#topic y'),
    `One\n${list}\nTwo\n${topic}\n#use-words c\n#topic y`
  );
  // Topic first, whichever was there
  assert.equal(put('#use-words a\nOne'), `${topic}\n${list}\nOne`);
  assert.equal(put(`${list}\nOne`), `${topic}\n${list}\nOne`);
  assert.equal(put('#topic x'), `${topic}\n${list}`);
  assert.equal(put(`#bars 16\n${topic}\nOne`), `#bars 16\n${topic}\n${list}\nOne`);
  assert.equal(put('One\n#topic x'), `${list}\nOne\n${topic}`);
  assert.equal(put('One\n#use-words a'), `${topic}\nOne\n${list}`);
});

test('placePrompt writes no more than needed', () => {
  const topic = '#topic [Your crew]';
  const list = '#use-words [gold]';
  const edits = (text: string) => placePrompt(text, 'Your crew', ['gold']);
  assert.deepEqual(edits(`${topic}\n${list}\nOne`), []);
  assert.deepEqual(edits(`One\r\n${list}\r\n${topic}`), []);
  assert.deepEqual(edits(`${list}\nOne`), [
    { lineNumber: 1, startColumn: 1, endColumn: 1, text: `${topic}\n` },
  ]);
  assert.deepEqual(edits(`${topic}\nOne`), [
    { lineNumber: 1, startColumn: 19, endColumn: 19, text: `\n${list}` },
  ]);
  // A line break in a topic would leave half of it in the lyrics
  assert.equal(place('', 'Your\ncrew ', ['gold']), `${topic}\n${list}\n`);
});

test('stripHashLines removes only the # lines', () => {
  assert.equal(stripHashLines('#use-words [a]\nOne\n\nTwo'), 'One\n\nTwo');
  assert.equal(stripHashLines('One\n#use-words [a]\n# Two\n#use-words b'), 'One\n# Two');
  assert.equal(stripHashLines('#use-words [a]\r\nOne\r\nTwo'), 'One\r\nTwo');
  assert.equal(stripHashLines('One\r\nTwo\n'), 'One\r\nTwo\n');
  assert.equal(stripHashLines('#use-words [a]'), '');
  assert.equal(
    stripHashLines(`${HASH_TAGS.map(({ tag }) => `#${tag} [8]`).join('\n')}\nOne\n#hashtag`),
    'One\n#hashtag'
  );
});
