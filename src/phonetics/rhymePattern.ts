/**
 * Advanced rhyme matcher.
 *
 * Turns a word's CMU pronunciation into one or more sound patterns (according
 * to the user's settings) and tests dictionary pronunciations against them.
 *
 * Pipeline:
 *   1. read the query pronunciation(s) the user ticked
 *   2. extract the piece to match (rhyme tail, stressed syllable, vowels, ...)
 *   3. optionally reverse that piece
 *   4. turn each phoneme into a matcher (exact / voicing mate / family / any),
 *      dropping phonemes whose class is set to "deleted"
 *   5. compare vowels with the chosen stress sensitivity
 *   6. allow extra sounds between pattern elements
 *   7. anchor the pattern (starts with / contains / ends with / equals) and
 *      choose which extra sounds may sit at the anchored edge
 *   8. keep a word if any of its pronunciations matches
 *   9. classify every match, then apply the rhyme filter and word filters
 */

export type SoundExtractor =
  | 'endRhyme'
  | 'endRhymePlus'
  | 'stressedSyllable'
  | 'stressedVowel'
  | 'stressedPlus1'
  | 'stressedPlus2'
  | 'stressedPlus3'
  | 'firstTwo'
  | 'toFirstVowel'
  | 'fromFirstVowel'
  | 'fromSecondVowel'
  | 'lastSyllable'
  | 'lastTwoSyllables'
  | 'lastThreeSyllables'
  | 'firstSyllable'
  | 'vowels'
  | 'consonants'
  | 'outerSounds'
  | 'wholeWord'
  | 'chunk3'
  | 'chunk4'
  | 'chunk5';
export type PhonemeOrder = 'normal' | 'reversed';
export type ConsonantMatch =
  | 'exact'
  | 'voicing'
  | 'familyVoicing'
  | 'family'
  | 'any'
  | 'deleted';
export type VowelMatch = 'exact' | 'shifted' | 'any' | 'deleted';
export type StressSensitivity = 'ignore' | 'stressedUnstressed' | 'exact';
export type SoundClass = 'none' | 'consonantsNoNRL' | 'consonants' | 'vowels' | 'any';
export type AnchorPosition = 'start' | 'inside' | 'end' | 'whole';
export type RhymeFilter = 'all' | 'noPerfect' | 'noRhymes';
export type PosFilter = 'any' | 'n' | 'v' | 'a' | 'r';
export type Commonness = 'common' | 'known' | 'all';
export type StressFilter = 'any' | 'samePattern' | 'sameSyllables';
export type SafetyFilter = 'any' | 'clean';
export type GroupBy =
  | 'syllables'
  | 'syllablesStress'
  | 'firstLetter'
  | 'stressedVowel'
  | 'rhymeTail'
  | 'pos'
  | 'commonness'
  | 'letterCount'
  | 'none';
export type RhymeType =
  | 'identical'
  | 'perfect'
  | 'slant'
  | 'assonance'
  | 'consonance'
  | 'other';
export type RhymePresetId =
  | 'classic'
  | 'best'
  | 'more'
  | 'loose'
  | 'perfect'
  | 'additive'
  | 'additivePlus'
  | 'family'
  | 'vowelShift'
  | 'soundsLike'
  | 'stressedContains'
  | 'stressedPlus1'
  | 'alliteration'
  | 'consonance'
  | 'assonance'
  | 'reverse'
  | 'vowelSandwich'
  | 'homophone'
  | 'chunk4'
  | 'custom';

export interface AdvancedRhymeSettings {
  preset: RhymePresetId;
  // Matching
  extractor: SoundExtractor;
  order: PhonemeOrder;
  consonantMatch: ConsonantMatch;
  vowelMatch: VowelMatch;
  stress: StressSensitivity;
  allowBetween: SoundClass;
  anchor: AnchorPosition;
  anchorEdge: SoundClass;
  rhymeFilter: RhymeFilter;
  // Word filters
  pos: PosFilter;
  commonness: Commonness;
  stressFilter: StressFilter;
  safety: SafetyFilter;
  // Display
  groupBy: GroupBy;
}

export const RHYME_TYPES: RhymeType[] = [
  'identical',
  'perfect',
  'slant',
  'assonance',
  'consonance',
  'other',
];

/** The matching part of the settings; presets only set these. */
type MatchValues = Pick<
  AdvancedRhymeSettings,
  | 'extractor'
  | 'order'
  | 'consonantMatch'
  | 'vowelMatch'
  | 'stress'
  | 'allowBetween'
  | 'anchor'
  | 'anchorEdge'
  | 'rhymeFilter'
>;

const PERFECT: MatchValues = {
  extractor: 'endRhyme',
  order: 'normal',
  consonantMatch: 'exact',
  vowelMatch: 'exact',
  stress: 'ignore',
  allowBetween: 'none',
  anchor: 'end',
  anchorEdge: 'none',
  rhymeFilter: 'all',
};

export const RHYME_PRESETS: Record<Exclude<RhymePresetId, 'custom'>, MatchValues> = {
  // "classic" runs the original perfect + slant finder; its values only
  // decide what the dials show.
  classic: PERFECT,
  best: {
    ...PERFECT,
    consonantMatch: 'family',
    allowBetween: 'consonantsNoNRL',
    anchorEdge: 'consonantsNoNRL',
  },
  more: {
    ...PERFECT,
    consonantMatch: 'family',
    vowelMatch: 'shifted',
    allowBetween: 'consonants',
    anchorEdge: 'consonants',
  },
  loose: {
    ...PERFECT,
    consonantMatch: 'any',
    vowelMatch: 'shifted',
    allowBetween: 'any',
    anchorEdge: 'consonants',
  },
  perfect: PERFECT,
  additive: { ...PERFECT, anchorEdge: 'consonants' },
  additivePlus: { ...PERFECT, anchorEdge: 'any' },
  family: { ...PERFECT, consonantMatch: 'family' },
  vowelShift: { ...PERFECT, vowelMatch: 'shifted' },
  soundsLike: { ...PERFECT, extractor: 'wholeWord', anchor: 'inside' },
  stressedContains: { ...PERFECT, extractor: 'stressedSyllable', anchor: 'inside' },
  stressedPlus1: { ...PERFECT, extractor: 'stressedPlus1', anchor: 'inside' },
  alliteration: { ...PERFECT, extractor: 'firstSyllable', vowelMatch: 'deleted', anchor: 'start' },
  consonance: { ...PERFECT, extractor: 'consonants', anchor: 'whole' },
  assonance: { ...PERFECT, extractor: 'vowels', anchor: 'whole' },
  reverse: { ...PERFECT, order: 'reversed', anchor: 'inside' },
  vowelSandwich: { ...PERFECT, extractor: 'outerSounds', allowBetween: 'consonants', anchor: 'whole' },
  homophone: { ...PERFECT, extractor: 'wholeWord', anchor: 'whole' },
  chunk4: { ...PERFECT, extractor: 'chunk4', anchor: 'inside' },
};

export const DEFAULT_RHYME_SETTINGS: AdvancedRhymeSettings = {
  preset: 'best',
  ...RHYME_PRESETS.best,
  pos: 'any',
  commonness: 'known',
  stressFilter: 'any',
  safety: 'any',
  groupBy: 'syllablesStress',
};

/** Applies a preset's matching values, keeping the user's filters and grouping. */
export function settingsForPreset(
  preset: RhymePresetId,
  current: AdvancedRhymeSettings
): AdvancedRhymeSettings {
  if (preset === 'custom') return { ...current, preset: 'custom' };
  return { ...current, ...RHYME_PRESETS[preset], preset };
}

const ENUMS = {
  preset: [
    'classic', 'best', 'more', 'loose', 'perfect', 'additive', 'additivePlus', 'family',
    'vowelShift', 'soundsLike', 'stressedContains', 'stressedPlus1', 'alliteration',
    'consonance', 'assonance', 'reverse', 'vowelSandwich', 'homophone', 'chunk4', 'custom',
  ],
  extractor: [
    'endRhyme', 'endRhymePlus', 'stressedSyllable', 'stressedVowel', 'stressedPlus1',
    'stressedPlus2', 'stressedPlus3', 'firstTwo', 'toFirstVowel', 'fromFirstVowel',
    'fromSecondVowel', 'lastSyllable', 'lastTwoSyllables', 'lastThreeSyllables',
    'firstSyllable', 'vowels', 'consonants', 'outerSounds', 'wholeWord', 'chunk3',
    'chunk4', 'chunk5',
  ],
  order: ['normal', 'reversed'],
  consonantMatch: ['exact', 'voicing', 'familyVoicing', 'family', 'any', 'deleted'],
  vowelMatch: ['exact', 'shifted', 'any', 'deleted'],
  stress: ['ignore', 'stressedUnstressed', 'exact'],
  allowBetween: ['none', 'consonantsNoNRL', 'consonants', 'vowels', 'any'],
  anchor: ['start', 'inside', 'end', 'whole'],
  anchorEdge: ['none', 'consonantsNoNRL', 'consonants', 'vowels', 'any'],
  rhymeFilter: ['all', 'noPerfect', 'noRhymes'],
  pos: ['any', 'n', 'v', 'a', 'r'],
  commonness: ['common', 'known', 'all'],
  stressFilter: ['any', 'samePattern', 'sameSyllables'],
  safety: ['any', 'clean'],
  groupBy: [
    'syllables', 'syllablesStress', 'firstLetter', 'stressedVowel', 'rhymeTail', 'pos',
    'commonness', 'letterCount', 'none',
  ],
} as const;

/** Validates settings read from storage, falling back to defaults field by field. */
export function sanitizeRhymeSettings(raw: unknown): AdvancedRhymeSettings {
  const out: AdvancedRhymeSettings = { ...DEFAULT_RHYME_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(ENUMS) as Array<keyof typeof ENUMS>) {
    const value = obj[key];
    if (typeof value === 'string' && (ENUMS[key] as readonly string[]).includes(value)) {
      (out as unknown as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Phoneme helpers
// ---------------------------------------------------------------------------

const VOWEL_RE = /^(AA|AE|AH|AO|AW|AY|EH|ER|EY|IH|IY|OW|OY|UH|UW)[012]?$/;

export function isVowel(p: string): boolean {
  return VOWEL_RE.test(p);
}

export function basePhoneme(p: string): string {
  return p.replace(/[012]$/, '');
}

function stressOf(p: string): string {
  const m = /[012]$/.exec(p);
  return m ? m[0] : '0';
}

/** "SU" style stress map: S for a stressed vowel (primary or secondary), U for unstressed. */
export function stressMap(phonemes: string[]): string {
  return phonemes
    .filter(isVowel)
    .map((p) => (stressOf(p) === '0' ? 'U' : 'S'))
    .join('');
}

const VOICING_MATES: Record<string, string> = {
  P: 'B', B: 'P',
  T: 'D', D: 'T',
  K: 'G', G: 'K',
  F: 'V', V: 'F',
  TH: 'DH', DH: 'TH',
  S: 'Z', Z: 'S',
  SH: 'ZH', ZH: 'SH',
  CH: 'JH', JH: 'CH',
};

const VOICED = new Set([
  'B', 'D', 'G', 'V', 'DH', 'Z', 'ZH', 'JH', 'M', 'N', 'NG', 'L', 'R', 'W', 'Y',
]);

const CONSONANT_FAMILIES: Record<string, string> = {
  P: 'stop', B: 'stop', T: 'stop', D: 'stop', K: 'stop', G: 'stop',
  F: 'fric', V: 'fric', TH: 'fric', DH: 'fric', S: 'fric', Z: 'fric',
  SH: 'fric', ZH: 'fric', HH: 'fric',
  CH: 'affr', JH: 'affr',
  M: 'nasal', N: 'nasal', NG: 'nasal',
  L: 'liquid', R: 'liquid',
  W: 'glide', Y: 'glide',
};

/** Vowels a listener hears as close neighbours (tongue position / glide). */
const VOWEL_NEIGHBOURS: Record<string, string[]> = {
  IY: ['IH', 'EY'],
  IH: ['IY', 'EH'],
  EY: ['EH', 'IY', 'AY'],
  EH: ['IH', 'EY', 'AE'],
  AE: ['EH', 'AA'],
  AA: ['AO', 'AH', 'AE'],
  AO: ['AA', 'OW'],
  AH: ['AA', 'ER', 'UH'],
  ER: ['AH'],
  OW: ['AO', 'UW'],
  UH: ['UW', 'AH'],
  UW: ['UH', 'OW'],
  AY: ['AA', 'EY'],
  AW: ['AA', 'OW'],
  OY: ['AO', 'OW'],
};

function consonantMatches(pattern: string, cand: string, mode: ConsonantMatch): boolean {
  if (mode === 'any') return true;
  if (pattern === cand) return true;
  if (mode === 'exact' || mode === 'deleted') return false;
  if (mode === 'voicing') return VOICING_MATES[pattern] === cand;
  const sameFamily =
    CONSONANT_FAMILIES[pattern] !== undefined &&
    CONSONANT_FAMILIES[pattern] === CONSONANT_FAMILIES[cand];
  if (mode === 'familyVoicing') return sameFamily && VOICED.has(pattern) === VOICED.has(cand);
  return sameFamily;
}

function stressMatches(pattern: string, cand: string, mode: StressSensitivity): boolean {
  if (mode === 'ignore') return true;
  const a = stressOf(pattern);
  const b = stressOf(cand);
  if (mode === 'exact') return a === b;
  return (a !== '0') === (b !== '0');
}

function vowelMatches(
  pattern: string,
  cand: string,
  mode: VowelMatch,
  stress: StressSensitivity
): boolean {
  if (!stressMatches(pattern, cand, stress)) return false;
  if (mode === 'any') return true;
  const a = basePhoneme(pattern);
  const b = basePhoneme(cand);
  if (a === b) return true;
  if (mode === 'shifted') return VOWEL_NEIGHBOURS[a]?.includes(b) ?? false;
  return false;
}

const NRL = new Set(['N', 'R', 'L']);

function inClass(p: string, cls: SoundClass): boolean {
  switch (cls) {
    case 'any':
      return true;
    case 'none':
      return false;
    case 'vowels':
      return isVowel(p);
    case 'consonants':
      return !isVowel(p);
    case 'consonantsNoNRL':
      return !isVowel(p) && !NRL.has(p);
  }
}

// ---------------------------------------------------------------------------
// Steps 2–4: build the pattern(s)
// ---------------------------------------------------------------------------

function vowelIndices(phonemes: string[]): number[] {
  const out: number[] = [];
  phonemes.forEach((p, i) => {
    if (isVowel(p)) out.push(i);
  });
  return out;
}

/** Index of the last primary-stressed vowel (else secondary, else last vowel). */
function stressedIndex(phonemes: string[]): number {
  for (const digit of ['1', '2']) {
    for (let i = phonemes.length - 1; i >= 0; i--) {
      if (isVowel(phonemes[i]) && phonemes[i].endsWith(digit)) return i;
    }
  }
  const vowels = vowelIndices(phonemes);
  return vowels.length ? vowels[vowels.length - 1] : 0;
}

function chunks(phonemes: string[], n: number): string[][] {
  if (phonemes.length <= n) return [phonemes];
  const out: string[][] = [];
  for (let i = 0; i + n <= phonemes.length; i++) out.push(phonemes.slice(i, i + n));
  return out;
}

/** Returns the piece(s) of the pronunciation to match. Chunk extractors return several. */
export function extractPieces(phonemes: string[], extractor: SoundExtractor): string[][] {
  const vowels = vowelIndices(phonemes);
  const fromVowelFromEnd = (n: number) =>
    vowels.length ? phonemes.slice(vowels[Math.max(0, vowels.length - n)]) : [...phonemes];
  const stressed = stressedIndex(phonemes);

  switch (extractor) {
    case 'endRhyme':
      return [phonemes.slice(stressed)];
    case 'endRhymePlus': {
      let start = stressed;
      while (start > 0 && !isVowel(phonemes[start - 1])) start--;
      return [phonemes.slice(start)];
    }
    case 'stressedSyllable': {
      let start = stressed;
      while (start > 0 && !isVowel(phonemes[start - 1])) start--;
      let end = stressed + 1;
      while (end < phonemes.length && !isVowel(phonemes[end])) end++;
      // Leave the last consonant before the next vowel to that vowel's syllable
      if (end < phonemes.length && end - stressed > 1) end--;
      return [phonemes.slice(start, end)];
    }
    case 'stressedVowel':
      return [phonemes.slice(stressed, stressed + 1)];
    case 'stressedPlus1':
      return [phonemes.slice(stressed, stressed + 2)];
    case 'stressedPlus2':
      return [phonemes.slice(stressed, stressed + 3)];
    case 'stressedPlus3':
      return [phonemes.slice(stressed, stressed + 4)];
    case 'firstTwo':
      return [phonemes.slice(0, 2)];
    case 'toFirstVowel':
    case 'firstSyllable':
      return [vowels.length ? phonemes.slice(0, vowels[0] + 1) : [...phonemes]];
    case 'fromFirstVowel':
      return [vowels.length ? phonemes.slice(vowels[0]) : [...phonemes]];
    case 'fromSecondVowel':
      return [vowels.length > 1 ? phonemes.slice(vowels[1]) : fromVowelFromEnd(1)];
    case 'lastSyllable':
      return [fromVowelFromEnd(1)];
    case 'lastTwoSyllables':
      return [fromVowelFromEnd(2)];
    case 'lastThreeSyllables':
      return [fromVowelFromEnd(3)];
    case 'vowels':
      return [phonemes.filter(isVowel)];
    case 'consonants':
      return [phonemes.filter((p) => !isVowel(p))];
    case 'outerSounds': {
      if (phonemes.length < 2) return [[...phonemes]];
      const inner = phonemes.slice(1, -1).filter(isVowel);
      return [[phonemes[0], ...inner, phonemes[phonemes.length - 1]]];
    }
    case 'chunk3':
      return chunks(phonemes, 3);
    case 'chunk4':
      return chunks(phonemes, 4);
    case 'chunk5':
      return chunks(phonemes, 5);
    case 'wholeWord':
    default:
      return [[...phonemes]];
  }
}

/** The first extracted piece. */
export function extractSounds(phonemes: string[], extractor: SoundExtractor): string[] {
  return extractPieces(phonemes, extractor)[0] ?? [];
}

/** The sound patterns (after extraction, ordering and deletion) a candidate must contain. */
export function buildPatterns(phonemes: string[], settings: AdvancedRhymeSettings): string[][] {
  return extractPieces(phonemes, settings.extractor)
    .map((piece) => (settings.order === 'reversed' ? [...piece].reverse() : piece))
    .map((piece) =>
      piece.filter((p) =>
        isVowel(p) ? settings.vowelMatch !== 'deleted' : settings.consonantMatch !== 'deleted'
      )
    )
    .filter((piece) => piece.length > 0);
}

/** The first pattern, for display and simple callers. */
export function buildPattern(phonemes: string[], settings: AdvancedRhymeSettings): string[] {
  return buildPatterns(phonemes, settings)[0] ?? [];
}

/** For vowel-only / consonant-only extractors, candidates are compared on the same projection. */
function projectCandidate(phonemes: string[], extractor: SoundExtractor): string[] {
  if (extractor === 'vowels') return phonemes.filter(isVowel);
  if (extractor === 'consonants') return phonemes.filter((p) => !isVowel(p));
  return phonemes;
}

// ---------------------------------------------------------------------------
// Steps 5–7: match a candidate pronunciation against a pattern
// ---------------------------------------------------------------------------

export function matchesPattern(
  pattern: string[],
  candidatePhonemes: string[],
  settings: AdvancedRhymeSettings
): boolean {
  if (pattern.length === 0) return false;
  const cand = projectCandidate(candidatePhonemes, settings.extractor);
  if (cand.length === 0) return false;

  const anchorStart = settings.anchor === 'start' || settings.anchor === 'whole';
  const anchorEnd = settings.anchor === 'end' || settings.anchor === 'whole';

  const elementMatches = (pat: string, c: string): boolean => {
    const pv = isVowel(pat);
    if (pv !== isVowel(c)) return false;
    return pv
      ? vowelMatches(pat, c, settings.vowelMatch, settings.stress)
      : consonantMatches(pat, c, settings.consonantMatch);
  };

  const tailAllowed = (from: number): boolean => {
    for (let i = from; i < cand.length; i++) {
      if (!inClass(cand[i], settings.anchorEdge)) return false;
    }
    return true;
  };

  const matchFrom = (pi: number, ci: number): boolean => {
    if (pi === pattern.length) {
      return anchorEnd ? tailAllowed(ci) : true;
    }
    if (ci >= cand.length) return false;
    if (elementMatches(pattern[pi], cand[ci]) && matchFrom(pi + 1, ci + 1)) {
      return true;
    }
    // Extra sound between two pattern elements
    if (pi > 0 && inClass(cand[ci], settings.allowBetween)) {
      return matchFrom(pi, ci + 1);
    }
    return false;
  };

  for (let start = 0; start < cand.length; start++) {
    if (matchFrom(0, start)) return true;
    // With a start anchor, only skip leading sounds the anchor edge allows
    if (anchorStart && !inClass(cand[start], settings.anchorEdge)) break;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Step 9: classify a match
// ---------------------------------------------------------------------------

/** The candidate's sounds from the vowel that lines up with the start of the query's rhyme tail. */
function alignedTail(candPhonemes: string[], vowelCount: number): string[] {
  const vowels = vowelIndices(candPhonemes);
  if (vowels.length === 0) return candPhonemes.map(basePhoneme);
  const idx = vowels[Math.max(0, vowels.length - Math.max(1, vowelCount))];
  return candPhonemes.slice(idx).map(basePhoneme);
}

/**
 * Classifies how `cand` rhymes with `query`, independent of the search settings:
 * identical (same word or same sounds), perfect (same stressed tail),
 * slant (same vowels, consonants are close relatives), assonance (same vowels),
 * consonance (same consonants), other.
 */
export function classifyRhyme(
  queryWord: string,
  queryPhonemes: string[],
  candWord: string,
  candPhonemes: string[]
): RhymeType {
  if (queryWord === candWord) return 'identical';
  if (queryPhonemes.map(basePhoneme).join(' ') === candPhonemes.map(basePhoneme).join(' ')) {
    return 'identical';
  }

  const qt = extractSounds(queryPhonemes, 'endRhyme').map(basePhoneme);
  const ct = alignedTail(candPhonemes, qt.filter(isVowel).length);
  if (qt.join(' ') === ct.join(' ')) return 'perfect';

  const qv = qt.filter(isVowel).join(' ');
  const cv = ct.filter(isVowel).join(' ');
  const qc = qt.filter((p) => !isVowel(p));
  const cc = ct.filter((p) => !isVowel(p));

  if (qv === cv) {
    const close =
      qc.length === cc.length && qc.every((p, i) => consonantMatches(p, cc[i], 'family'));
    return close ? 'slant' : 'assonance';
  }
  if (qc.length > 0 && qc.join(' ') === cc.join(' ')) return 'consonance';
  return 'other';
}

/** Rhyme types hidden by each rhyme filter. */
export function excludedTypes(filter: RhymeFilter): Set<RhymeType> {
  if (filter === 'noPerfect') return new Set(['identical', 'perfect']);
  if (filter === 'noRhymes') return new Set(['identical', 'perfect', 'slant']);
  return new Set();
}

/** Words ranked within this many most-frequent spoken words count as "common". */
export const COMMON_RANK = 15000;
