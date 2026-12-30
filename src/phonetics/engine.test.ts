import test from 'node:test';
import assert from 'node:assert/strict';
import { dictionary as cmuRawDictionary } from 'cmu-pronouncing-dictionary';
import { HASH_TAGS } from '../freestyle/hashLines';
import {
  analyzeLyrics,
  buildParsedDictionary,
  cleanCmuPronunciation,
  findRhymesForWord,
  lookupWordEntries,
} from './engine';

const SAMPLE_RAW_DICT = {
  light: 'L AY1 T',
  tonight: 'T AH0 N AY1 T',
  midnight: 'M IH1 D N AY2 T',
  satellite: 'S AE1 T AH0 L AY2 T',
  mountain: 'M AW1 N T AH0 N',
  fountain: 'F AW1 N T AH0 N',
  read: 'R IY1 D',
  'read(2)': 'R EH1 D',
  red: 'R EH1 D',
  seed: 'S IY1 D',
  time: 'T AY1 M',
  rhyme: 'R AY1 M',
  sky: 'S K AY1',
  high: 'HH AY1',
  the: 'DH AH0',
  in: 'IH0 N',
  running: 'R AH1 N IH0 NG',
  aalborg: 'AO1 L B AO0 R G # place, danish',
};

test('cleanCmuPronunciation strips inline comments and splits ARPAbet tokens', () => {
  assert.deepEqual(cleanCmuPronunciation('AO1 L B AO0 R G # place, danish'), [
    'AO1',
    'L',
    'B',
    'AO0',
    'R',
    'G',
  ]);
});

test('buildParsedDictionary preserves alternate pronunciations and extracts rhyme tails', () => {
  const dict = buildParsedDictionary(SAMPLE_RAW_DICT);
  const readEntries = lookupWordEntries(dict, 'read');
  assert.equal(readEntries.length, 2);
  assert.equal(readEntries[0].rhymeTail, 'IY D');
  assert.equal(readEntries[1].rhymeTail, 'EH D');

  const satellite = lookupWordEntries(dict, 'satellite')[0];
  assert.equal(satellite.syllables, 3);
  assert.equal(satellite.rhymeTail, 'AY T');
});

test('analyzeLyrics groups end rhymes and internal rhymes with accurate Monaco 1-based columns', () => {
  const dict = buildParsedDictionary(SAMPLE_RAW_DICT);
  const lyrics = [
    '[Verse 1]',
    'Chasing the light in the midnight sky',
    'Under a satellite burning so high',
  ].join('\n');

  const res = analyzeLyrics(dict, lyrics, { mode: 'internal', filterStopwords: true });

  assert.equal(res.stats.lineCount, 3);
  assert.equal(res.stats.nonEmptyLineCount, 2);
  assert.equal(res.rhymeGroups.length, 2);

  const ayGroup = res.rhymeGroups.find((g) => g.rhymeKey === 'AY');
  assert.ok(ayGroup);
  assert.deepEqual(
    ayGroup.tokens.map((t) => t.word),
    ['sky', 'high']
  );

  const aytGroup = res.rhymeGroups.find((g) => g.rhymeKey === 'AY T');
  assert.ok(aytGroup);
  assert.deepEqual(
    aytGroup.tokens.map((t) => t.word),
    ['light', 'midnight', 'satellite']
  );

  const lightToken = res.tokens.find((t) => t.word === 'light');
  assert.ok(lightToken);
  assert.equal(lightToken.lineNumber, 2);
  assert.equal(lightToken.startColumn, 13);
  assert.equal(lightToken.endColumn, 18);
});

test('analyzeLyrics disambiguates alternate pronunciations in context', () => {
  const dict = buildParsedDictionary(SAMPLE_RAW_DICT);

  const redRes = analyzeLyrics(dict, 'The book is read\nThe ink is red', {
    mode: 'end',
  });
  assert.equal(redRes.rhymeGroups.length, 1);
  assert.equal(redRes.rhymeGroups[0].rhymeKey, 'EH D');

  const seedRes = analyzeLyrics(dict, 'Words I read\nPlant a seed', {
    mode: 'end',
  });
  assert.equal(seedRes.rhymeGroups.length, 1);
  assert.equal(seedRes.rhymeGroups[0].rhymeKey, 'IY D');
});

test('analyzeLyrics supports multisyllable and assonance modes', () => {
  const dict = buildParsedDictionary(SAMPLE_RAW_DICT);
  const lyrics = 'Climb the mountain\nBy the fountain\nIn time we fly high';

  const multi = analyzeLyrics(dict, lyrics, { mode: 'multisyllable' });
  assert.equal(multi.rhymeGroups.length, 1);
  assert.equal(multi.rhymeGroups[0].rhymeKey, 'AW N T AH N');

  const assonance = analyzeLyrics(dict, lyrics, { mode: 'assonance' });
  const ayAssonance = assonance.rhymeGroups.find((g) => g.rhymeKey === 'AY');
  assert.ok(assonance.rhymeGroups.length >= 1);
  assert.ok(ayAssonance);
  assert.ok(ayAssonance.uniqueWords.includes('time'));
  assert.ok(ayAssonance.uniqueWords.includes('high'));
});

test('full CMU dictionary loads and returns accurate perfect and slant rhyme suggestions', () => {
  const fullDict = buildParsedDictionary(cmuRawDictionary);
  assert.ok(fullDict.wordCount > 100000);

  const timeLookup = findRhymesForWord(fullDict, 'time', 1, 40);
  assert.ok(timeLookup.entry);
  assert.equal(timeLookup.entry.syllables, 1);
  assert.ok(timeLookup.perfectRhymes.some((r) => r.word === 'rhyme'));
  assert.ok(timeLookup.perfectRhymes.some((r) => r.word === 'chime'));

  const melodyLookup = findRhymesForWord(fullDict, 'melody', 2, 40);
  assert.ok(melodyLookup.entry);
  assert.equal(melodyLookup.entry.syllables, 3);
  assert.ok(
    melodyLookup.slantRhymes.some(
      (r) => r.word === 'remedy' || r.word === 'comedy' || r.word === 'parody'
    )
  );
});

test('mosaic multi-word rhyming pairs Needy with need men, need me, and knee deep', () => {
  const fullDict = buildParsedDictionary(cmuRawDictionary);
  const lyrics = [
    'She gets a little needy',
    "I don't really need men",
    "When I'm in too knee deep",
    'Tell me that you need me',
  ].join('\n');

  for (const mode of ['internal', 'end', 'multisyllable'] as const) {
    const res = analyzeLyrics(fullDict, lyrics, { mode, filterStopwords: true });
    const needyGroup = res.rhymeGroups.find((g) =>
      g.tokens.some((t) => t.word.toLowerCase() === 'needy')
    );
    assert.ok(needyGroup, `Expected needy group in ${mode} mode`);
    const words = needyGroup.tokens.map((t) => t.word.toLowerCase());
    assert.ok(words.includes('needy'));
    assert.ok(words.includes('need men'));
    assert.ok(words.includes('knee deep'));
    assert.ok(words.includes('need me'));
  }
});

test('combined internal + multi-syllable mode detects per-slot 2-word vowel chains and boundary echoes', () => {
  const fullDict = buildParsedDictionary(cmuRawDictionary);
  const lyrics = [
    'so i rose and grew balls and told these hoes to screw off.',
    "opposing you is what im 'posed to do alls",
    'i did was say what i was feeling when that vocal booth calls.',
    'mistook me because i looked soft. Now i hope my vocals',
    'huant the studios when im gone.',
  ].join('\n');

  const res = analyzeLyrics(fullDict, lyrics, {
    mode: 'internal',
    filterStopwords: true,
  });

  const slot1 = res.rhymeGroups.find((g) => g.rhymeKey === 'UW');
  assert.ok(slot1, 'Expected UW slot group');
  assert.equal(slot1.colorIndex, 0);
  assert.deepEqual(
    slot1.tokens.map((t) => t.word),
    ['grew', 'screw', 'booth']
  );

  const slot2 = res.rhymeGroups.find((g) => g.rhymeKey === 'AA/AO');
  assert.ok(slot2, 'Expected AA/AO slot group');
  assert.equal(slot2.colorIndex, 1);
  assert.deepEqual(
    slot2.tokens.map((t) => t.word),
    ['balls', 'off', 'alls', 'calls', 'soft']
  );

  // Combined mode still detects standard internal rhymes without breaking multi-syllable slots
  const owz = res.rhymeGroups.find((g) => g.rhymeKey === 'OW Z');
  assert.ok(owz, 'Expected internal OW Z group for rose / hoes / studios');
  assert.deepEqual(
    owz.tokens.map((t) => t.word),
    ['rose', 'hoes', 'studios']
  );
});

test('# lines add no lines, words, syllables or rhymes', () => {
  const dict = buildParsedDictionary(SAMPLE_RAW_DICT);
  const verse = 'Chasing the light\nInto the midnight';
  const plain = analyzeLyrics(dict, verse);
  const tags = HASH_TAGS.map(({ tag }) => `#${tag} [satellite, tonight]`).join('\n');
  const listed = analyzeLyrics(dict, `${tags}\n${verse}`);
  const [first, second] = [HASH_TAGS.length + 1, HASH_TAGS.length + 2];

  const { lineCount: _all, elapsedMs: _ms, ...counts } = plain.stats;
  const { lineCount: _all2, elapsedMs: _ms2, ...listedCounts } = listed.stats;
  assert.deepEqual(listedCounts, counts);
  assert.deepEqual(listed.tokens.map((t) => [t.word, t.lineNumber]), [
    ['Chasing', first],
    ['the', first],
    ['light', first],
    ['Into', second],
    ['the', second],
    ['midnight', second],
  ]);

  // Other lines that start with # are ordinary lyrics
  assert.equal(analyzeLyrics(dict, '# light').stats.wordCount, 1);
});

test('an analysis says which #rhyme-with words a line ends in a rhyme for', () => {
  const dict = buildParsedDictionary(cmuRawDictionary);
  const rhymed = (text: string) => Object.fromEntries(analyzeLyrics(dict, text).rhymeWith);

  assert.deepEqual(rhymed('#rhyme-with [Night, gold]\nInto the light'), { night: true, gold: false });
  assert.deepEqual(rhymed('Growing old!\n#rhyme-with gold\n#rhyme-with night'), { gold: true, night: false });
  // Only the end of a line counts, and the word itself is no rhyme
  assert.deepEqual(rhymed('#rhyme-with night\nThe light went out'), { night: false });
  assert.deepEqual(rhymed('#rhyme-with night\nAll NIGHT,'), { night: false });
  // Nor do section headers and other # lines
  assert.deepEqual(rhymed('#rhyme-with night\n[Light]\n#note light\n#use-words light'), { night: false });
  assert.deepEqual(rhymed('#rhyme-with night\n#blessed light'), { night: true });
  // Any pronunciation will do
  assert.deepEqual(rhymed('#rhyme-with read\nSo red\n#rhyme-with seed\nI read'), { read: true, seed: true });
  // The near rhymes across two words that the editor highlights
  assert.deepEqual(rhymed('#rhyme-with needy\nAll you need me'), { needy: true });
  // Same vowel only is not enough
  assert.deepEqual(rhymed('#rhyme-with night\nAll the time'), { night: false });
  // Several words rhyme by their end; accents and curly apostrophes do not matter
  assert.deepEqual(rhymed('#rhyme-with [ferris wheel, can’t]\nWhat I feel\nMy aunt'), {
    'ferris wheel': true,
    "can't": true,
  });
  assert.deepEqual(rhymed('#rhyme-with ferris wheel,\nBig wheel'), { 'ferris wheel': false });
  // No answer for what has no sound here
  assert.deepEqual(rhymed('#rhyme-with 99, ночь\nLight'), {});
  assert.deepEqual(rhymed('Light\nNight'), {});
});
