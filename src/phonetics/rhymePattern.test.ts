import test from 'node:test';
import assert from 'node:assert/strict';
import { dictionary as cmuRawDictionary } from 'cmu-pronouncing-dictionary';
import { buildParsedDictionary, findAdvancedRhymes } from './engine';
import {
  buildPattern,
  buildPatterns,
  classifyRhyme,
  DEFAULT_RHYME_SETTINGS,
  extractSounds,
  matchesPattern,
  RHYME_PRESETS,
  sanitizeRhymeSettings,
  settingsForPreset,
  type AdvancedRhymeSettings,
} from './rhymePattern';

const NIGHT = ['N', 'AY1', 'T'];

function custom(overrides: Partial<AdvancedRhymeSettings>): AdvancedRhymeSettings {
  return { ...settingsForPreset('perfect', DEFAULT_RHYME_SETTINGS), preset: 'custom', ...overrides };
}

test('extractors pick the right piece of the pronunciation', () => {
  assert.deepEqual(extractSounds(NIGHT, 'endRhyme'), ['AY1', 'T']);
  const satellite = ['S', 'AE1', 'T', 'AH0', 'L', 'AY2', 'T'];
  assert.deepEqual(extractSounds(satellite, 'endRhyme'), satellite.slice(1));
  assert.deepEqual(extractSounds(satellite, 'lastSyllable'), ['AY2', 'T']);
  assert.deepEqual(extractSounds(satellite, 'lastTwoSyllables'), ['AH0', 'L', 'AY2', 'T']);
  assert.deepEqual(extractSounds(satellite, 'firstSyllable'), ['S', 'AE1']);
  assert.deepEqual(extractSounds(satellite, 'vowels'), ['AE1', 'AH0', 'AY2']);
  assert.deepEqual(extractSounds(satellite, 'consonants'), ['S', 'T', 'L', 'T']);
});

test('reversed order flips the extracted piece (night end rhyme -> T AY1)', () => {
  assert.deepEqual(buildPattern(NIGHT, custom({ order: 'reversed' })), ['T', 'AY1']);
});

test('deleted consonants/vowels are removed from the pattern', () => {
  assert.deepEqual(buildPattern(NIGHT, custom({ consonantMatch: 'deleted' })), ['AY1']);
  assert.deepEqual(buildPattern(NIGHT, custom({ vowelMatch: 'deleted' })), ['T']);
});

test('consonant match modes', () => {
  const pattern = ['AY1', 'T'];
  const ride = ['R', 'AY1', 'D'];
  const vibe = ['V', 'AY1', 'B'];
  const time = ['T', 'AY1', 'M'];
  assert.equal(matchesPattern(pattern, ride, custom({ consonantMatch: 'exact' })), false);
  assert.equal(matchesPattern(pattern, ride, custom({ consonantMatch: 'voicing' })), true);
  assert.equal(matchesPattern(pattern, vibe, custom({ consonantMatch: 'voicing' })), false);
  assert.equal(matchesPattern(pattern, vibe, custom({ consonantMatch: 'family' })), true);
  assert.equal(matchesPattern(pattern, time, custom({ consonantMatch: 'family' })), false);
  assert.equal(matchesPattern(pattern, time, custom({ consonantMatch: 'any' })), true);
});

test('vowel match and stress sensitivity', () => {
  const pattern = ['IY1', 'T'];
  assert.equal(matchesPattern(pattern, ['S', 'IH1', 'T'], custom({})), false);
  assert.equal(matchesPattern(pattern, ['S', 'IH1', 'T'], custom({ vowelMatch: 'shifted' })), true);
  assert.equal(matchesPattern(pattern, ['S', 'UW1', 'T'], custom({ vowelMatch: 'shifted' })), false);
  assert.equal(matchesPattern(pattern, ['S', 'UW1', 'T'], custom({ vowelMatch: 'any' })), true);
  // stress
  const unstressed = ['K', 'AA1', 'N', 'S', 'IY0', 'T'];
  assert.equal(matchesPattern(pattern, unstressed, custom({ stress: 'ignore' })), true);
  assert.equal(matchesPattern(pattern, unstressed, custom({ stress: 'stressedUnstressed' })), false);
  assert.equal(matchesPattern(['IY1', 'T'], ['IY2', 'T'], custom({ stress: 'stressedUnstressed' })), true);
  assert.equal(matchesPattern(['IY1', 'T'], ['IY2', 'T'], custom({ stress: 'exact' })), false);
});

test('allow-between lets extra sounds sit inside the pattern', () => {
  const pattern = ['AY1', 'T'];
  const fights = ['F', 'AY1', 'T', 'S'];
  const iced = ['AY1', 'S', 'T'];
  assert.equal(matchesPattern(pattern, iced, custom({})), false);
  assert.equal(matchesPattern(pattern, iced, custom({ allowBetween: 'consonants' })), true);
  assert.equal(matchesPattern(pattern, iced, custom({ allowBetween: 'vowels' })), false);
  // trailing S is an anchor-edge question, not allow-between
  assert.equal(matchesPattern(pattern, fights, custom({ allowBetween: 'any' })), false);
  assert.equal(matchesPattern(pattern, fights, custom({ anchorEdge: 'consonants' })), true);
});

test('anchor position', () => {
  const pattern = ['AY1', 'T'];
  const lighthouse = ['L', 'AY1', 'T', 'HH', 'AW2', 'S'];
  const item = ['AY1', 'T', 'AH0', 'M'];
  assert.equal(matchesPattern(pattern, lighthouse, custom({ anchor: 'end' })), false);
  assert.equal(matchesPattern(pattern, lighthouse, custom({ anchor: 'inside' })), true);
  assert.equal(matchesPattern(pattern, item, custom({ anchor: 'start' })), true);
  assert.equal(matchesPattern(pattern, lighthouse, custom({ anchor: 'start' })), false);
  assert.equal(matchesPattern(pattern, lighthouse, custom({ anchor: 'start', anchorEdge: 'consonants' })), true);
  assert.equal(matchesPattern(pattern, ['AY1', 'T'], custom({ anchor: 'whole' })), true);
  assert.equal(matchesPattern(pattern, NIGHT, custom({ anchor: 'whole' })), false);
});

test('classifyRhyme labels matches', () => {
  assert.equal(classifyRhyme('night', NIGHT, 'knight', NIGHT), 'identical');
  assert.equal(classifyRhyme('night', NIGHT, 'light', ['L', 'AY1', 'T']), 'perfect');
  assert.equal(classifyRhyme('night', NIGHT, 'ride', ['R', 'AY1', 'D']), 'slant');
  assert.equal(classifyRhyme('night', NIGHT, 'time', ['T', 'AY1', 'M']), 'assonance');
  assert.equal(classifyRhyme('night', NIGHT, 'note', ['N', 'OW1', 'T']), 'consonance');
});

test('sanitizeRhymeSettings drops bad values', () => {
  const s = sanitizeRhymeSettings({ extractor: 'bogus', order: 'reversed', preset: 'slant', commonness: 'all' });
  assert.equal(s.extractor, DEFAULT_RHYME_SETTINGS.extractor);
  assert.equal(s.order, 'reversed');
  assert.equal(s.preset, DEFAULT_RHYME_SETTINGS.preset);
  assert.equal(s.commonness, 'all');
  assert.deepEqual(sanitizeRhymeSettings(null), DEFAULT_RHYME_SETTINGS);
});

test('settingsForPreset keeps filters and grouping', () => {
  const start = { ...DEFAULT_RHYME_SETTINGS, safety: 'clean' as const, groupBy: 'pos' as const };
  const next = settingsForPreset('assonance', start);
  assert.equal(next.preset, 'assonance');
  assert.equal(next.extractor, 'vowels');
  assert.equal(next.safety, 'clean');
  assert.equal(next.groupBy, 'pos');
});

test('every preset builds a non-empty pattern for a normal word', () => {
  for (const id of Object.keys(RHYME_PRESETS) as Array<keyof typeof RHYME_PRESETS>) {
    const s = settingsForPreset(id, DEFAULT_RHYME_SETTINGS);
    assert.ok(buildPatterns(['M', 'IH1', 'D', 'N', 'AY2', 'T'], s)[0].length > 0, id);
  }
});

const fullDict = buildParsedDictionary(cmuRawDictionary);

test('findAdvancedRhymes: perfect preset on the full CMU dictionary', () => {
  const res = findAdvancedRhymes(fullDict, 'night', settingsForPreset('perfect', DEFAULT_RHYME_SETTINGS));
  const words = res.advanced!.matches.map((m) => m.word);
  for (const w of ['light', 'bite', 'tonight', 'satellite']) assert.ok(words.includes(w), w);
  assert.ok(!words.includes('night'), 'the query word itself is left out');
  assert.ok(res.advanced!.matches.every((m) => m.type === 'perfect' || m.type === 'identical'));
  assert.deepEqual(res.advanced!.pattern, ['AY1', 'T']);
});

test('findAdvancedRhymes: hiding perfect rhymes keeps near rhymes', () => {
  const res = findAdvancedRhymes(fullDict, 'night', {
    ...settingsForPreset('best', DEFAULT_RHYME_SETTINGS),
    rhymeFilter: 'noPerfect',
  });
  const words = res.advanced!.matches.map((m) => m.word);
  assert.ok(words.includes('ride'));
  assert.ok(!words.includes('light'));
  assert.ok(!words.includes('knight'));
});

test('findAdvancedRhymes: homophones and alliteration presets', () => {
  const homo = findAdvancedRhymes(fullDict, 'night', settingsForPreset('homophone', DEFAULT_RHYME_SETTINGS));
  const homoWords = homo.advanced!.matches.map((m) => m.word);
  assert.ok(homoWords.includes('knight'));
  assert.ok(!homoWords.includes('light'));
  const allit = findAdvancedRhymes(fullDict, 'bat', settingsForPreset('alliteration', DEFAULT_RHYME_SETTINGS), 1, 20000);
  const words = allit.advanced!.matches.map((m) => m.word);
  assert.ok(words.includes('ball') && words.includes('bed'));
  assert.ok(!words.includes('cat'));
});

test('findAdvancedRhymes: reports pronunciations and honours the pick', () => {
  const all = findAdvancedRhymes(fullDict, 'read', settingsForPreset('perfect', DEFAULT_RHYME_SETTINGS));
  assert.ok(all.advanced!.pronunciations.length >= 2);
  assert.deepEqual(all.advanced!.used, all.advanced!.pronunciations.map((_, i) => i));
  const first = all.advanced!.pronunciations[0].join(' ');
  const idx = first.includes('IY') ? 0 : 1;
  const picked = findAdvancedRhymes(fullDict, 'read', settingsForPreset('perfect', DEFAULT_RHYME_SETTINGS), 1, 1500, [idx]);
  const words = picked.advanced!.matches.map((m) => m.word);
  assert.ok(words.includes('seed'));
  assert.ok(!words.includes('bed'));
});

test('findAdvancedRhymes: word filters use the word info table', () => {
  const dict = buildParsedDictionary({
    night: 'N AY1 T',
    light: 'L AY1 T',
    bite: 'B AY1 T',
    kite: 'K AY1 T',
    blight: 'B L AY1 T',
    __wordinfo__: 'light\t200\tn\t\nbite\t9000\tnv\t\nkite\t20000\tn\tx',
  });
  const base = settingsForPreset('perfect', DEFAULT_RHYME_SETTINGS);
  const words = (s: AdvancedRhymeSettings) =>
    findAdvancedRhymes(dict, 'night', s).advanced!.matches.map((m) => m.word);
  assert.deepEqual(words({ ...base, commonness: 'all' }), ['light', 'bite', 'kite', 'blight']);
  assert.deepEqual(words({ ...base, commonness: 'known' }), ['light', 'bite', 'kite']);
  assert.deepEqual(words({ ...base, commonness: 'common' }), ['light', 'bite']);
  assert.deepEqual(words({ ...base, pos: 'v' }), ['bite']);
  assert.deepEqual(words({ ...base, safety: 'clean' }), ['light', 'bite']);
});

test('findAdvancedRhymes: reversed end rhyme of night finds words ending in T AY', () => {
  const res = findAdvancedRhymes(fullDict, 'night', custom({ order: 'reversed', commonness: 'all' }));
  const words = res.advanced!.matches.map((m) => m.word);
  assert.deepEqual(res.advanced!.pattern, ['T', 'AY1']);
  assert.ok(words.includes('tie'));
  assert.ok(words.includes('thai') || words.includes('stye') || words.includes('sty'));
});
