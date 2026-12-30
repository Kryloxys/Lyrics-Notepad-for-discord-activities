import { isHashLine, isLyricLine, plainText, readWordList } from '../freestyle/hashLines';
import type {
  AnalysisStats,
  LineAnalysis,
  LyricAnalysisResult,
  PhonemeEntry,
  RhymeGroup,
  RhymeMode,
  RhymeSearchResult,
  RhymeSuggestion,
  WordToken,
} from './types';
import type { AdvancedRhymeMatch } from './types';
import {
  buildPatterns,
  classifyRhyme,
  COMMON_RANK,
  excludedTypes,
  matchesPattern,
  RHYME_TYPES,
  stressMap,
  type AdvancedRhymeSettings,
} from './rhymePattern';

export type RawDictionary = Record<string, string>;

export interface ParsedDictionary {
  byWord: Map<string, PhonemeEntry[]>;
  byTail: Map<string, string[]>;
  byVowel: Map<string, string[]>;
  byEndSyllable: Map<string, string[]>;
  byTwoSylEnd: Map<string, string[]>;
  /** Commonness rank, part of speech and explicit flag per word (may be empty). */
  info: Map<string, WordInfo>;
  wordCount: number;
}

export interface WordInfo {
  /** Rank in spoken-English frequency (1 = most common); undefined if unknown. */
  rank?: number;
  /** Part-of-speech letters: n noun, v verb, a adjective, r adverb, o other. */
  pos: string;
  explicit: boolean;
}

/** Key in the dictionary asset that carries the word-info table instead of a pronunciation. */
export const WORD_INFO_KEY = '__wordinfo__';

export function parseWordInfo(table: string | undefined): Map<string, WordInfo> {
  const info = new Map<string, WordInfo>();
  if (!table) return info;
  for (const line of table.split('\n')) {
    const [word, rank, pos, flag] = line.split('\t');
    if (!word) continue;
    info.set(word, {
      rank: rank ? Number(rank) : undefined,
      pos: pos ?? '',
      explicit: flag === 'x',
    });
  }
  return info;
}

export const RHYME_PALETTE_SIZE = 12;

export const INTERNAL_STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'of',
  'in',
  'on',
  'at',
  'to',
  'for',
  'with',
  'by',
  'from',
  'as',
  'is',
  'am',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'it',
  'its',
  "it's",
  'that',
  'this',
  'these',
  'those',
  'if',
  'so',
  'my',
  'your',
  'his',
  'her',
  'our',
  'their',
  'he',
  'she',
  'we',
  'they',
  'i',
  'you',
  'me',
  'him',
  'us',
  'them',
  'do',
  'does',
  'did',
  'have',
  'has',
  'had',
  'not',
  'no',
]);

const ARPABET_VOWELS = new Set([
  'AA',
  'AE',
  'AH',
  'AO',
  'AW',
  'AY',
  'EH',
  'ER',
  'EY',
  'IH',
  'IY',
  'OW',
  'OY',
  'UH',
  'UW',
]);

export function stripStress(phoneme: string): string {
  return phoneme.replace(/[012]$/, '');
}

export function getStressDigit(phoneme: string): '0' | '1' | '2' | null {
  const match = phoneme.match(/([012])$/);
  return match ? (match[1] as '0' | '1' | '2') : null;
}

export function isVowelPhoneme(phoneme: string): boolean {
  return ARPABET_VOWELS.has(stripStress(phoneme));
}

export function cleanCmuPronunciation(raw: string): string[] {
  const withoutComment = raw.split('#')[0]?.trim() ?? '';
  if (!withoutComment) return [];
  return withoutComment.split(/\s+/).filter(Boolean);
}

export function stripAltSuffix(key: string): string {
  return key.replace(/\(\d+\)$/, '').toLowerCase();
}

export function getFinalSyllableTail(phonemes: string[]): string {
  for (let i = phonemes.length - 1; i >= 0; i--) {
    if (isVowelPhoneme(phonemes[i])) {
      return phonemes.slice(i).map(stripStress).join(' ');
    }
  }
  return phonemes.map(stripStress).join(' ');
}

export function getTwoSyllableEndTail(phonemes: string[]): string | null {
  let vowelsSeen = 0;
  for (let i = phonemes.length - 1; i >= 0; i--) {
    if (isVowelPhoneme(phonemes[i])) {
      vowelsSeen += 1;
      if (vowelsSeen === 2) {
        return phonemes.slice(i).map(stripStress).join(' ');
      }
    }
  }
  return null;
}

export function buildPhonemeEntry(
  word: string,
  phonemes: string[],
  source: 'cmu' | 'estimated' = 'cmu'
): PhonemeEntry {
  const vowelIndices: number[] = [];
  const stresses: Array<'0' | '1' | '2'> = [];

  for (let i = 0; i < phonemes.length; i++) {
    if (isVowelPhoneme(phonemes[i])) {
      vowelIndices.push(i);
      stresses.push(getStressDigit(phonemes[i]) ?? '0');
    }
  }

  const syllables = Math.max(1, vowelIndices.length);

  // Pick the last stressed vowel (primary '1' or secondary '2'),
  // falling back to the final vowel so words like "satellite" or "midnight"
  // rhyme cleanly on their final stressed syllable ("AY T").
  let tailStartIndex = phonemes.length - 1;
  let lastStressedPos = -1;
  for (let i = vowelIndices.length - 1; i >= 0; i--) {
    const stress = stresses[i];
    if (stress === '1' || stress === '2') {
      lastStressedPos = i;
      break;
    }
  }

  if (lastStressedPos >= 0) {
    tailStartIndex = vowelIndices[lastStressedPos];
  } else if (vowelIndices.length > 0) {
    tailStartIndex = vowelIndices[vowelIndices.length - 1];
  }

  const tailPhonemes = phonemes.slice(tailStartIndex).map(stripStress);
  const rhymeTail = tailPhonemes.join(' ');
  const rhymeTailSyllables = Math.max(
    1,
    phonemes.slice(tailStartIndex).filter(isVowelPhoneme).length
  );

  const stressedVowel =
    tailPhonemes.find((p) => ARPABET_VOWELS.has(p)) ?? tailPhonemes[0] ?? 'AH';

  const vowelSkeleton = vowelIndices
    .map((idx) => stripStress(phonemes[idx]))
    .join(' ');

  const stressPattern =
    stresses.length > 0
      ? stresses.map((s) => (s === '1' ? 'DUM' : s === '2' ? 'Dum' : 'da')).join('-')
      : 'DUM';

  return {
    word,
    phonemes,
    syllables,
    stressPattern,
    rhymeTail,
    rhymeTailSyllables,
    stressedVowel,
    vowelSkeleton,
    source,
  };
}

export function buildParsedDictionary(rawDict: RawDictionary): ParsedDictionary {
  const byWord = new Map<string, PhonemeEntry[]>();
  const byTail = new Map<string, string[]>();
  const byVowel = new Map<string, string[]>();
  const byEndSyllable = new Map<string, string[]>();
  const byTwoSylEnd = new Map<string, string[]>();

  for (const [rawKey, rawPron] of Object.entries(rawDict)) {
    if (rawKey.startsWith('__')) continue;
    const phonemes = cleanCmuPronunciation(rawPron);
    if (phonemes.length === 0) continue;

    const word = stripAltSuffix(rawKey);
    const entry = buildPhonemeEntry(word, phonemes, 'cmu');

    const existing = byWord.get(word);
    if (existing) {
      if (!existing.some((e) => e.phonemes.join(' ') === entry.phonemes.join(' '))) {
        existing.push(entry);
      }
    } else {
      byWord.set(word, [entry]);
    }

    // Index only primary/standard alphabetic words for the Rhyme Finder
    if (/^[a-z']+$/.test(word) && !rawKey.endsWith(')')) {
      const tailBucket = byTail.get(entry.rhymeTail);
      if (tailBucket) {
        tailBucket.push(word);
      } else {
        byTail.set(entry.rhymeTail, [word]);
      }

      const vowelBucket = byVowel.get(entry.stressedVowel);
      if (vowelBucket) {
        vowelBucket.push(word);
      } else {
        byVowel.set(entry.stressedVowel, [word]);
      }

      const endSyl = getFinalSyllableTail(entry.phonemes);
      const endBucket = byEndSyllable.get(endSyl);
      if (endBucket) {
        endBucket.push(word);
      } else {
        byEndSyllable.set(endSyl, [word]);
      }

      const twoSyl = getTwoSyllableEndTail(entry.phonemes);
      if (twoSyl) {
        const twoBucket = byTwoSylEnd.get(twoSyl);
        if (twoBucket) {
          twoBucket.push(word);
        } else {
          byTwoSylEnd.set(twoSyl, [word]);
        }
      }
    }
  }

  return {
    byWord,
    byTail,
    byVowel,
    byEndSyllable,
    byTwoSylEnd,
    info: parseWordInfo(rawDict[WORD_INFO_KEY]),
    wordCount: byWord.size,
  };
}

export function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
}

/**
 * Lightweight phonetic estimator for out-of-vocabulary slang, names, or newly typed partials.
 */
export function estimatePronunciation(word: string): PhonemeEntry {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) {
    return buildPhonemeEntry(word, ['AH0'], 'estimated');
  }

  const phonemes: string[] = [];
  let i = 0;

  while (i < clean.length) {
    const rest = clean.slice(i);
    const hasPriorVowel = phonemes.some(isVowelPhoneme);

    if (rest === 'ing' && hasPriorVowel) {
      phonemes.push('IH0', 'NG');
      i += 3;
    } else if (rest === 'er' && hasPriorVowel) {
      phonemes.push('ER0');
      i += 2;
    } else if (rest.startsWith('igh')) {
      phonemes.push('AY1');
      i += 3;
    } else if (rest.startsWith('tion') || rest.startsWith('sion')) {
      phonemes.push('SH', 'AH0', 'N');
      i += 4;
    } else if (rest.startsWith('ch')) {
      phonemes.push('CH');
      i += 2;
    } else if (rest.startsWith('sh')) {
      phonemes.push('SH');
      i += 2;
    } else if (rest.startsWith('th')) {
      phonemes.push('TH');
      i += 2;
    } else if (rest.startsWith('ng')) {
      phonemes.push('NG');
      i += 2;
    } else if (rest.startsWith('ee') || rest.startsWith('ea')) {
      phonemes.push('IY1');
      i += 2;
    } else if (rest.startsWith('oo')) {
      phonemes.push('UW1');
      i += 2;
    } else if (rest.startsWith('ai') || rest.startsWith('ay')) {
      phonemes.push('EY1');
      i += 2;
    } else if (rest.startsWith('oa') || rest.startsWith('ow')) {
      phonemes.push('OW1');
      i += 2;
    } else if (rest.startsWith('ou')) {
      phonemes.push('AW1');
      i += 2;
    } else {
      const ch = clean[i];
      const isFinalSilentE =
        ch === 'e' && i === clean.length - 1 && hasPriorVowel;
      if (!isFinalSilentE) {
        switch (ch) {
          case 'a':
            phonemes.push(
              (clean.endsWith('e') && i === clean.length - 3) ||
                clean.endsWith('ing')
                ? 'EY1'
                : 'AE1'
            );
            break;
          case 'e':
            phonemes.push('EH1');
            break;
          case 'i':
          case 'y':
            phonemes.push(
              clean.endsWith('e') && i === clean.length - 3 ? 'AY1' : 'IH1'
            );
            break;
          case 'o':
            phonemes.push(
              clean.endsWith('e') && i === clean.length - 3 ? 'OW1' : 'AA1'
            );
            break;
          case 'u':
            phonemes.push(hasPriorVowel ? 'AH0' : 'AH1');
            break;
          case 'b':
            phonemes.push('B');
            break;
          case 'c':
            phonemes.push(
              rest[1] === 'e' || rest[1] === 'i' || rest[1] === 'y' ? 'S' : 'K'
            );
            break;
          case 'd':
            phonemes.push('D');
            break;
          case 'f':
            phonemes.push('F');
            break;
          case 'g':
            phonemes.push('G');
            break;
          case 'h':
            phonemes.push('HH');
            break;
          case 'j':
            phonemes.push('JH');
            break;
          case 'k':
            phonemes.push('K');
            break;
          case 'l':
            phonemes.push('L');
            break;
          case 'm':
            phonemes.push('M');
            break;
          case 'n':
            phonemes.push('N');
            break;
          case 'p':
            phonemes.push('P');
            break;
          case 'q':
            phonemes.push('K', 'W');
            break;
          case 'r':
            phonemes.push('R');
            break;
          case 's':
            phonemes.push('S');
            break;
          case 't':
            phonemes.push('T');
            break;
          case 'v':
            phonemes.push('V');
            break;
          case 'w':
            phonemes.push('W');
            break;
          case 'x':
            phonemes.push('K', 'S');
            break;
          case 'z':
            phonemes.push('Z');
            break;
        }
      }
      i += 1;
    }
  }

  if (!phonemes.some(isVowelPhoneme)) {
    phonemes.push('AH1');
  }

  return buildPhonemeEntry(word, phonemes, 'estimated');
}

export function lookupWordEntries(
  dict: ParsedDictionary,
  rawWord: string
): PhonemeEntry[] {
  const norm = normalizeToken(rawWord);
  if (!norm) return [];

  const direct = dict.byWord.get(norm);
  if (direct && direct.length > 0) return direct;

  // Handle dropped 'g' in lyric contractions like "runnin'" -> "running"
  if (norm.endsWith("in'")) {
    const ingForm = norm.slice(0, -1) + 'g';
    const match = dict.byWord.get(ingForm);
    if (match && match.length > 0) return match;
  }

  // Strip leading/trailing apostrophe variants
  const strippedApos = norm.replace(/^'+|'+$/g, '');
  if (strippedApos && strippedApos !== norm) {
    const match = dict.byWord.get(strippedApos);
    if (match && match.length > 0) return match;
  }

  return [estimatePronunciation(norm)];
}

interface RawTokenMatch {
  word: string;
  normalized: string;
  lineNumber: number;
  startColumn: number;
  endColumn: number;
  isLineEnd: boolean;
  candidates: PhonemeEntry[];
}

export function tokenizeLyrics(
  dict: ParsedDictionary,
  text: string
): { tokens: RawTokenMatch[]; lineTexts: string[] } {
  const lineTexts = text.split(/\r?\n/);
  const tokens: RawTokenMatch[] = [];
  const wordRegex = /[A-Za-z][A-Za-z0-9']*|[0-9]+/g;

  for (let lineIdx = 0; lineIdx < lineTexts.length; lineIdx++) {
    const line = lineTexts[lineIdx];
    const lineNumber = lineIdx + 1;

    // Ignore section headers like [Chorus] or [Verse 1], and # lines like #use-words
    if (/^\s*\[[^\]]+\]\s*$/.test(line) || isHashLine(line)) {
      continue;
    }

    const lineMatches: RawTokenMatch[] = [];
    let match: RegExpExecArray | null;
    wordRegex.lastIndex = 0;

    while ((match = wordRegex.exec(line)) !== null) {
      const raw = match[0];
      const norm = normalizeToken(raw);
      if (!norm || /^\d+$/.test(norm)) continue;

      lineMatches.push({
        word: raw,
        normalized: norm,
        lineNumber,
        startColumn: match.index + 1,
        endColumn: match.index + raw.length + 1,
        isLineEnd: false,
        candidates: lookupWordEntries(dict, norm),
      });
    }

    if (lineMatches.length > 0) {
      lineMatches[lineMatches.length - 1].isLineEnd = true;
      tokens.push(...lineMatches);
    }
  }

  return { tokens, lineTexts };
}

const MOSAIC_IGNORED_LEAD_WORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'of',
  'in',
  'on',
  'at',
  'to',
  'for',
  'with',
  'by',
  'from',
  'as',
  'is',
  'am',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'it',
  'its',
  'that',
  'this',
  'these',
  'those',
  'if',
  'so',
]);

const MOSAIC_IGNORED_TRAIL_WORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'and',
  'or',
]);

function getVowelHeightBucket(vowel: string): string {
  if (vowel === 'IY' || vowel === 'IH' || vowel === 'EY' || vowel === 'EH') {
    return 'FRONT';
  }
  if (vowel === 'UW' || vowel === 'UH' || vowel === 'OW') {
    return 'BACK';
  }
  if (vowel === 'AA' || vowel === 'AO' || vowel === 'AE') {
    return 'OPEN';
  }
  return vowel;
}

interface MosaicSignature {
  key: string;
  displayTail: string;
  syllables: number;
}

function extractMosaicSignature(phonemes: string[]): MosaicSignature | null {
  const vowelIndices: number[] = [];
  for (let i = 0; i < phonemes.length; i++) {
    if (isVowelPhoneme(phonemes[i])) {
      vowelIndices.push(i);
    }
  }
  if (vowelIndices.length < 2) return null;

  // Start from the first stressed vowel ('1' or '2'), or second-to-last vowel
  let startVowelPos = 0;
  for (let i = 0; i < vowelIndices.length; i++) {
    const stress = getStressDigit(phonemes[vowelIndices[i]]);
    if (stress === '1' || stress === '2') {
      startVowelPos = i;
      break;
    }
  }

  // Require an exact 2-syllable tail from the anchor vowel so 3-syllable spans
  // don't falsely match on an unstressed middle syllable.
  if (vowelIndices.length - startVowelPos !== 2) {
    return null;
  }

  const v1Idx = vowelIndices[startVowelPos];
  const v2Idx = vowelIndices[startVowelPos + 1];
  const v1 = stripStress(phonemes[v1Idx]);
  const v2 = stripStress(phonemes[v2Idx]);
  const medial = phonemes.slice(v1Idx + 1, v2Idx).map(stripStress);

  if (medial.length === 0) return null;

  const tailPhonemes = phonemes.slice(v1Idx).map(stripStress);
  const key = `${v1}-${medial[0]}-${getVowelHeightBucket(v2)}`;

  return {
    key,
    displayTail: tailPhonemes.join(' '),
    syllables: 2,
  };
}

function normalizeMultiVowel(vowel: string): string {
  if (vowel === 'AA' || vowel === 'AO') return 'AA/AO';
  return vowel;
}

function getPrimaryCodaConsonants(phonemes: string[]): string[] {
  let targetIdx = -1;
  for (let i = phonemes.length - 1; i >= 0; i--) {
    if (isVowelPhoneme(phonemes[i])) {
      const stress = getStressDigit(phonemes[i]);
      if (stress === '1' || stress === '2') {
        targetIdx = i;
        break;
      }
      if (targetIdx === -1) targetIdx = i;
    }
  }
  if (targetIdx < 0) return [];
  const coda: string[] = [];
  for (let i = targetIdx + 1; i < phonemes.length; i++) {
    if (isVowelPhoneme(phonemes[i])) break;
    coda.push(stripStress(phonemes[i]));
  }
  return coda;
}

function isClauseOrLineBoundary(
  token: RawTokenMatch,
  lineTexts: string[]
): boolean {
  if (token.isLineEnd) return true;
  const line = lineTexts[token.lineNumber - 1] ?? '';
  const afterToken = line.slice(token.endColumn - 1);
  return /^\s*[.,!?;:]/.test(afterToken);
}

function hasBreakingPunctuationBetween(
  t1: RawTokenMatch,
  t2: RawTokenMatch,
  lineTexts: string[]
): boolean {
  if (t1.lineNumber !== t2.lineNumber) return true;
  const line = lineTexts[t1.lineNumber - 1] ?? '';
  const between = line.slice(t1.endColumn - 1, t2.startColumn - 1);
  return /[.,!?;:]/.test(between);
}

function getKeyForMode(entry: PhonemeEntry, mode: RhymeMode): string {
  if (mode === 'assonance') {
    return entry.stressedVowel;
  }
  return entry.rhymeTail;
}

export function analyzeLyrics(
  dict: ParsedDictionary,
  text: string,
  options: {
    requestId?: number;
    mode?: RhymeMode;
    filterStopwords?: boolean;
  } = {}
): LyricAnalysisResult {
  const startTime = performance.now();
  const requestId = options.requestId ?? 1;
  const mode: RhymeMode = options.mode ?? 'internal';
  const filterStopwords = options.filterStopwords ?? true;

  const { tokens: rawTokens, lineTexts } = tokenizeLyrics(dict, text);

  // Determine eligible tokens based on mode & stopword rules
  const isEligible = (t: RawTokenMatch): boolean => {
    if (mode === 'end') return t.isLineEnd;
    if (filterStopwords && !t.isLineEnd && INTERNAL_STOPWORDS.has(t.normalized)) {
      return false;
    }
    return true;
  };

  // Pass 1: Count how many distinct tokens can match each candidate key
  // so alternate pronunciations (e.g. "read" -> R IY1 D vs R EH1 D) pick
  // the pronunciation that actually rhymes in context.
  const keyFrequency = new Map<string, Set<string>>();
  for (const t of rawTokens) {
    if (!isEligible(t)) continue;
    for (const candidate of t.candidates) {
      const key = getKeyForMode(candidate, mode);
      if (mode === 'multisyllable' && candidate.rhymeTailSyllables < 2) {
        continue;
      }
      let wordSet = keyFrequency.get(key);
      if (!wordSet) {
        wordSet = new Set<string>();
        keyFrequency.set(key, wordSet);
      }
      wordSet.add(`${t.lineNumber}:${t.startColumn}`);
    }
  }

  // Pass 2: Choose best pronunciation entry per token
  const chosenEntries = rawTokens.map((t) => {
    let bestEntry = t.candidates[0];
    if (t.candidates.length > 1 && isEligible(t)) {
      let bestScore = -1;
      for (const candidate of t.candidates) {
        const key = getKeyForMode(candidate, mode);
        const freq = keyFrequency.get(key)?.size ?? 0;
        if (freq > bestScore) {
          bestScore = freq;
          bestEntry = candidate;
        }
      }
    }
    return { token: t, entry: bestEntry };
  });

  // Pass 2.5 (Mosaic Multi-Word Rhyme Detection):
  // Pair 2-syllable+ single words (e.g. "needy") with adjacent 2-word spans
  // (e.g. "need men", "need me", "knee deep") sharing stressed vowel + medial consonant + vowel height.
  interface MosaicCandidate {
    isPhrase: boolean;
    word: string;
    normalized: string;
    lineNumber: number;
    startColumn: number;
    endColumn: number;
    isLineEnd: boolean;
    tokenIds: string[];
    sig: MosaicSignature;
  }

  const mosaicBuckets = new Map<string, MosaicCandidate[]>();
  if (mode !== 'assonance') {
    for (let i = 0; i < chosenEntries.length; i++) {
      const curr = chosenEntries[i];
      const currId = `${curr.token.lineNumber}:${curr.token.startColumn}`;

      // Single multi-syllable word candidate (eligible in current mode)
      if (isEligible(curr.token) && curr.entry.rhymeTailSyllables >= 2) {
        const sig = extractMosaicSignature(curr.entry.phonemes);
        if (sig) {
          const bucket = mosaicBuckets.get(sig.key) ?? [];
          bucket.push({
            isPhrase: false,
            word: curr.token.word,
            normalized: curr.token.normalized,
            lineNumber: curr.token.lineNumber,
            startColumn: curr.token.startColumn,
            endColumn: curr.token.endColumn,
            isLineEnd: curr.token.isLineEnd,
            tokenIds: [currId],
            sig,
          });
          mosaicBuckets.set(sig.key, bucket);
        }
      }

      // Adjacent 2-word phrase candidate on the same line without breaking punctuation
      const next = chosenEntries[i + 1];
      if (
        next &&
        next.token.lineNumber === curr.token.lineNumber &&
        !hasBreakingPunctuationBetween(curr.token, next.token, lineTexts) &&
        !MOSAIC_IGNORED_LEAD_WORDS.has(curr.token.normalized) &&
        !MOSAIC_IGNORED_TRAIL_WORDS.has(next.token.normalized)
      ) {
        if (mode === 'end' && !next.token.isLineEnd) {
          continue;
        }
        const combinedPhonemes = [...curr.entry.phonemes, ...next.entry.phonemes];
        const sig = extractMosaicSignature(combinedPhonemes);
        if (sig) {
          const nextId = `${next.token.lineNumber}:${next.token.startColumn}`;
          const phraseText = `${curr.token.word} ${next.token.word}`;
          const bucket = mosaicBuckets.get(sig.key) ?? [];
          bucket.push({
            isPhrase: true,
            word: phraseText,
            normalized: phraseText.toLowerCase(),
            lineNumber: curr.token.lineNumber,
            startColumn: curr.token.startColumn,
            endColumn: next.token.endColumn,
            isLineEnd: next.token.isLineEnd,
            tokenIds: [currId, nextId],
            sig,
          });
          mosaicBuckets.set(sig.key, bucket);
        }
      }
    }
  }

  const activeGroups: RhymeGroup[] = [];
  const tokenToGroup = new Map<string, { groupId: string; colorIndex: number }>();
  const claimedTokenIds = new Set<string>();
  let colorCounter = 0;

  // Promote valid mosaic groups that link at least one 2-word phrase with a single multi-syllable anchor
  // (in end mode, also allow phrase-to-phrase line endings)
  for (const [mosaicKey, rawMembers] of mosaicBuckets.entries()) {
    const nonOverlapping: MosaicCandidate[] = [];
    const seenIds = new Set<string>();
    for (const m of rawMembers) {
      if (m.tokenIds.some((id) => seenIds.has(id) || claimedTokenIds.has(id))) {
        continue;
      }
      nonOverlapping.push(m);
      for (const id of m.tokenIds) seenIds.add(id);
    }

    if (nonOverlapping.length < 2) continue;
    const hasPhrase = nonOverlapping.some((m) => m.isPhrase);
    if (!hasPhrase) continue;
    if (mode !== 'end' && !nonOverlapping.some((m) => !m.isPhrase)) {
      continue;
    }

    const distinctWords = Array.from(
      new Set(nonOverlapping.map((m) => m.normalized))
    );
    if (distinctWords.length < 2) continue;

    const anchorSingle = nonOverlapping.find((m) => !m.isPhrase) ?? nonOverlapping[0];
    const colorIndex = colorCounter % RHYME_PALETTE_SIZE;
    const groupId = `rg-${colorCounter}-mosaic-${mosaicKey}`;
    colorCounter += 1;

    activeGroups.push({
      id: groupId,
      rhymeKey: mosaicKey,
      displayTail: anchorSingle.sig.displayTail,
      colorIndex,
      syllables: anchorSingle.sig.syllables,
      occurrences: nonOverlapping.length,
      uniqueWords: distinctWords,
      tokens: nonOverlapping.map((m) => ({
        id: m.tokenIds[0],
        word: m.word,
        lineNumber: m.lineNumber,
        startColumn: m.startColumn,
        endColumn: m.endColumn,
        isLineEnd: m.isLineEnd,
      })),
    });

    for (const m of nonOverlapping) {
      for (const id of m.tokenIds) {
        claimedTokenIds.add(id);
        tokenToGroup.set(id, { groupId, colorIndex });
      }
    }
  }

  // Pass 2.6 (Multi-Word Per-Slot Vowel-Sequence Chains + Boundary Slant Echoes):
  // Detects repeating 2-word vowel sequences across adjacent 1-syllable content pairs
  // (e.g. "grew balls", "screw off", "booth calls") and highlights each syllable slot
  // in its own contrasting color, plus clause/line-boundary echoes ("alls", "soft").
  if (mode === 'internal' || mode === 'multisyllable') {
    type ChosenItem = (typeof chosenEntries)[number];
    interface SlotPair {
      t1: ChosenItem;
      t2: ChosenItem;
      id1: string;
      id2: string;
      v1: string;
      v2: string;
      atBoundary: boolean;
    }

    const pairBuckets = new Map<string, SlotPair[]>();
    for (let i = 0; i < chosenEntries.length - 1; i++) {
      const t1 = chosenEntries[i];
      const t2 = chosenEntries[i + 1];
      const id1 = `${t1.token.lineNumber}:${t1.token.startColumn}`;
      const id2 = `${t2.token.lineNumber}:${t2.token.startColumn}`;
      if (claimedTokenIds.has(id1) || claimedTokenIds.has(id2)) continue;
      if (hasBreakingPunctuationBetween(t1.token, t2.token, lineTexts)) continue;
      if (
        INTERNAL_STOPWORDS.has(t1.token.normalized) ||
        INTERNAL_STOPWORDS.has(t2.token.normalized)
      ) {
        continue;
      }
      if (t1.entry.syllables !== 1 || t2.entry.syllables !== 1) continue;

      const v1 = normalizeMultiVowel(t1.entry.stressedVowel);
      const v2 = normalizeMultiVowel(t2.entry.stressedVowel);
      const seqKey = `${v1}>${v2}`;
      const list = pairBuckets.get(seqKey) ?? [];
      list.push({
        t1,
        t2,
        id1,
        id2,
        v1,
        v2,
        atBoundary: isClauseOrLineBoundary(t2.token, lineTexts),
      });
      pairBuckets.set(seqKey, list);
    }

    const sortedSeqEntries = Array.from(pairBuckets.entries()).sort((a, b) => {
      const countDiff = b[1].length - a[1].length;
      if (countDiff !== 0) return countDiff;
      const bBounds = b[1].filter((p) => p.atBoundary).length;
      const aBounds = a[1].filter((p) => p.atBoundary).length;
      return bBounds - aBounds;
    });

    const appendSlotGroup = (
      slotVowel: string,
      seedItems: ChosenItem[],
      seqKey: string,
      slotIdx: number
    ) => {
      const slotItems = [...seedItems];
      const activeCodas = new Set<string>(
        seedItems.map(
          (item) => getPrimaryCodaConsonants(item.entry.phonemes)[0] ?? ''
        )
      );

      // Sweep unclaimed clause/line-boundary slant matches sharing this slot's vowel & coda consonant
      for (const candidate of chosenEntries) {
        const cid = `${candidate.token.lineNumber}:${candidate.token.startColumn}`;
        if (claimedTokenIds.has(cid)) continue;
        if (INTERNAL_STOPWORDS.has(candidate.token.normalized)) continue;
        if (candidate.entry.syllables !== 1) continue;
        if (!isClauseOrLineBoundary(candidate.token, lineTexts)) continue;
        if (normalizeMultiVowel(candidate.entry.stressedVowel) !== slotVowel) {
          continue;
        }
        const firstCoda =
          getPrimaryCodaConsonants(candidate.entry.phonemes)[0] ?? '';
        if (!activeCodas.has(firstCoda)) continue;

        claimedTokenIds.add(cid);
        slotItems.push(candidate);
      }

      slotItems.sort(
        (a, b) =>
          a.token.lineNumber - b.token.lineNumber ||
          a.token.startColumn - b.token.startColumn
      );

      const colorIndex = colorCounter % RHYME_PALETTE_SIZE;
      const groupId = `rg-${colorCounter}-slot${slotIdx}-${seqKey.replace(/[^A-Z0-9]+/gi, '_')}`;
      colorCounter += 1;

      const distinctWords = Array.from(
        new Set(slotItems.map((m) => m.token.normalized))
      );

      activeGroups.push({
        id: groupId,
        rhymeKey: slotVowel,
        displayTail: slotVowel,
        colorIndex,
        syllables: 1,
        occurrences: slotItems.length,
        uniqueWords: distinctWords,
        tokens: slotItems.map((m) => ({
          id: `${m.token.lineNumber}:${m.token.startColumn}`,
          word: m.token.word,
          lineNumber: m.token.lineNumber,
          startColumn: m.token.startColumn,
          endColumn: m.token.endColumn,
          isLineEnd: m.token.isLineEnd,
        })),
      });

      for (const m of slotItems) {
        tokenToGroup.set(`${m.token.lineNumber}:${m.token.startColumn}`, {
          groupId,
          colorIndex,
        });
      }
    };

    for (const [seqKey, rawPairs] of sortedSeqEntries) {
      const validPairs: SlotPair[] = [];
      const localUsed = new Set<string>();
      for (const p of rawPairs) {
        if (
          claimedTokenIds.has(p.id1) ||
          claimedTokenIds.has(p.id2) ||
          localUsed.has(p.id1) ||
          localUsed.has(p.id2)
        ) {
          continue;
        }
        validPairs.push(p);
        localUsed.add(p.id1);
        localUsed.add(p.id2);
      }

      if (validPairs.length < 2) continue;
      const distinctPairTexts = new Set(
        validPairs.map((p) => `${p.t1.token.normalized} ${p.t2.token.normalized}`)
      );
      if (distinctPairTexts.size < 2) continue;

      const hasBoundary = validPairs.some((p) => p.atBoundary);
      if (!hasBoundary && validPairs.length < 3) continue;

      for (const p of validPairs) {
        claimedTokenIds.add(p.id1);
        claimedTokenIds.add(p.id2);
      }

      const { v1, v2 } = validPairs[0];
      if (v1 === v2) {
        const combined = validPairs.flatMap((p) => [p.t1, p.t2]);
        appendSlotGroup(v1, combined, seqKey, 1);
      } else {
        appendSlotGroup(
          v1,
          validPairs.map((p) => p.t1),
          seqKey,
          1
        );
        appendSlotGroup(
          v2,
          validPairs.map((p) => p.t2),
          seqKey,
          2
        );
      }
    }
  }

  // Pass 3: Standard single-word rhyme grouping for remaining unclaimed tokens
  const groupedTokens = new Map<
    string,
    Array<{ token: RawTokenMatch; entry: PhonemeEntry; key: string }>
  >();

  for (const item of chosenEntries) {
    const id = `${item.token.lineNumber}:${item.token.startColumn}`;
    if (claimedTokenIds.has(id)) continue;
    if (!isEligible(item.token)) continue;
    if (mode === 'multisyllable' && item.entry.rhymeTailSyllables < 2) {
      continue;
    }
    const key = getKeyForMode(item.entry, mode);
    const list = groupedTokens.get(key);
    if (list) {
      list.push({ ...item, key });
    } else {
      groupedTokens.set(key, [{ ...item, key }]);
    }
  }

  for (const [key, members] of groupedTokens.entries()) {
    if (members.length < 2) continue;

    const distinctWords = Array.from(
      new Set(members.map((m) => m.token.normalized))
    );
    const hasLineEnd = members.some((m) => m.token.isLineEnd);
    if (distinctWords.length < 2 && !hasLineEnd) {
      continue;
    }

    const colorIndex = colorCounter % RHYME_PALETTE_SIZE;
    const groupId = `rg-${colorCounter}-${key.replace(/\s+/g, '_')}`;
    colorCounter += 1;

    const group: RhymeGroup = {
      id: groupId,
      rhymeKey: key,
      displayTail: key,
      colorIndex,
      syllables: members[0].entry.rhymeTailSyllables,
      occurrences: members.length,
      uniqueWords: distinctWords,
      tokens: members.map((m) => ({
        id: `${m.token.lineNumber}:${m.token.startColumn}`,
        word: m.token.word,
        lineNumber: m.token.lineNumber,
        startColumn: m.token.startColumn,
        endColumn: m.token.endColumn,
        isLineEnd: m.token.isLineEnd,
      })),
    };

    activeGroups.push(group);
    for (const m of members) {
      tokenToGroup.set(`${m.token.lineNumber}:${m.token.startColumn}`, {
        groupId,
        colorIndex,
      });
    }
  }

  // Order rhyme groups by first appearance in the lyrics
  activeGroups.sort(
    (a, b) =>
      a.tokens[0].lineNumber - b.tokens[0].lineNumber ||
      a.tokens[0].startColumn - b.tokens[0].startColumn
  );

  const finalTokens: WordToken[] = chosenEntries.map(({ token, entry }) => {
    const id = `${token.lineNumber}:${token.startColumn}`;
    const groupMatch = tokenToGroup.get(id);
    return {
      id,
      word: token.word,
      normalized: token.normalized,
      lineNumber: token.lineNumber,
      startColumn: token.startColumn,
      endColumn: token.endColumn,
      isLineEnd: token.isLineEnd,
      entry,
      rhymeGroupId: groupMatch?.groupId ?? null,
      colorIndex: groupMatch?.colorIndex ?? null,
    };
  });

  // Build per-line analysis
  const tokensByLine = new Map<number, WordToken[]>();
  for (const tok of finalTokens) {
    const arr = tokensByLine.get(tok.lineNumber);
    if (arr) {
      arr.push(tok);
    } else {
      tokensByLine.set(tok.lineNumber, [tok]);
    }
  }

  const lines: LineAnalysis[] = lineTexts.map((lineText, idx) => {
    const lineNumber = idx + 1;
    const lineTokens = tokensByLine.get(lineNumber) ?? [];
    const syllables = lineTokens.reduce((sum, t) => sum + t.entry.syllables, 0);
    const stressPattern = lineTokens.map((t) => t.entry.stressPattern).join(' · ');
    const endToken = lineTokens.length > 0 ? lineTokens[lineTokens.length - 1] : null;

    return {
      lineNumber,
      text: lineText,
      wordCount: lineTokens.length,
      syllables,
      stressPattern,
      endWord: endToken?.word ?? null,
      endRhymeKey: endToken ? getKeyForMode(endToken.entry, mode) : null,
      endRhymeGroupId: endToken?.rhymeGroupId ?? null,
      endColorIndex: endToken?.colorIndex ?? null,
    };
  });

  const nonEmptyLineCount = lines.filter((l) => l.wordCount > 0).length;
  const wordCount = finalTokens.length;
  const totalSyllables = finalTokens.reduce((sum, t) => sum + t.entry.syllables, 0);
  const rhymingWordCount = finalTokens.filter((t) => t.rhymeGroupId !== null).length;
  const rhymeDensity =
    wordCount > 0 ? Math.round((rhymingWordCount / wordCount) * 100) : 0;

  const stats: AnalysisStats = {
    lineCount: lineTexts.length,
    nonEmptyLineCount,
    wordCount,
    totalSyllables,
    rhymeGroupCount: activeGroups.length,
    rhymingWordCount,
    rhymeDensity,
    elapsedMs: Math.max(0.1, Math.round((performance.now() - startTime) * 10) / 10),
  };

  return {
    requestId,
    mode,
    tokens: finalTokens,
    rhymeGroups: activeGroups,
    lines,
    stats,
    rhymeWith: checkRhymeWith(dict, lineTexts),
  };
}

/**
 * For each `#rhyme-with` word: whether a lyric line ends in a rhyme for it. Two texts
 * rhyme if the End rhymes mode puts their ends in one group. Words that have no sound
 * in the dictionary's alphabet are left out.
 */
function checkRhymeWith(
  dict: ParsedDictionary,
  lineTexts: readonly string[]
): Map<string, boolean> {
  const wanted = new Set(readWordList(lineTexts, 'rhyme-with').map(({ key }) => key));
  if (wanted.size === 0) return new Map();
  const lyrics = Array.from(new Set(lineTexts.filter(isLyricLine).map(plainText)));

  const answers = new Map<string, boolean>();
  for (const word of wanted) {
    if (tokenizeLyrics(dict, word).tokens.length === 0) continue;
    const rhymed = lyrics.some((line) => {
      const [a, b] = analyzeLyrics(dict, `${word}\n${line}`, { mode: 'end' }).lines;
      return (
        a.endRhymeGroupId !== null &&
        a.endRhymeGroupId === b.endRhymeGroupId &&
        normalizeToken(a.endWord!) !== normalizeToken(b.endWord!)
      );
    });
    answers.set(word, rhymed);
  }
  return answers;
}

export function findRhymesForWord(
  dict: ParsedDictionary,
  query: string,
  requestId = 1,
  limit = 48
): RhymeSearchResult {
  const norm = normalizeToken(query);
  if (!norm) {
    return {
      requestId,
      query,
      entry: null,
      perfectRhymes: [],
      slantRhymes: [],
    };
  }

  const entries = lookupWordEntries(dict, norm);
  const primary = entries[0] ?? null;
  if (!primary) {
    return {
      requestId,
      query,
      entry: null,
      perfectRhymes: [],
      slantRhymes: [],
    };
  }

  const perfectSet = new Set<string>();
  const perfectRhymes: RhymeSuggestion[] = [];

  for (const variant of entries) {
    const bucket = dict.byTail.get(variant.rhymeTail) ?? [];
    for (const candidateWord of bucket) {
      if (candidateWord === norm || perfectSet.has(candidateWord)) continue;
      if (candidateWord.includes("'")) continue;
      const candidateEntry = dict.byWord.get(candidateWord)?.[0];
      if (!candidateEntry) continue;
      perfectSet.add(candidateWord);
      perfectRhymes.push({
        word: candidateWord,
        syllables: candidateEntry.syllables,
        phonemes: candidateEntry.phonemes,
        rhymeTail: candidateEntry.rhymeTail,
        matchType: 'perfect',
      });
    }
  }

  // Sort perfect rhymes by syllable count ascending, then shorter/simpler words first
  perfectRhymes.sort(
    (a, b) =>
      a.syllables - b.syllables ||
      a.word.length - b.word.length ||
      a.word.localeCompare(b.word)
  );
  const limitedPerfectRhymes = perfectRhymes.slice(0, limit);

  const slantSet = new Set<string>();
  const slantScored: Array<{ item: RhymeSuggestion; score: number }> = [];
  const endSyl = getFinalSyllableTail(primary.phonemes);
  const twoSyl = getTwoSyllableEndTail(primary.phonemes);

  // 1. Prioritize words sharing the exact last two syllables (e.g. melody -> comedy, remedy, parody)
  if (twoSyl) {
    const twoBucket = dict.byTwoSylEnd.get(twoSyl) ?? [];
    for (const candidateWord of twoBucket) {
      if (candidateWord === norm || perfectSet.has(candidateWord) || slantSet.has(candidateWord)) continue;
      if (candidateWord.includes("'")) continue;
      const candidateEntry = dict.byWord.get(candidateWord)?.[0];
      if (!candidateEntry) continue;
      slantSet.add(candidateWord);
      const vowelMatchBonus = candidateEntry.stressedVowel === primary.stressedVowel ? 30 : 0;
      const sylDiffPenalty = Math.abs(candidateEntry.syllables - primary.syllables) * 4;
      slantScored.push({
        score: 70 + vowelMatchBonus - sylDiffPenalty,
        item: {
          word: candidateWord,
          syllables: candidateEntry.syllables,
          phonemes: candidateEntry.phonemes,
          rhymeTail: candidateEntry.rhymeTail,
          matchType: 'slant',
        },
      });
    }
  }

  // 2. Also include stressed-vowel assonance matches with matching syllable count / coda
  const vowelBucket = dict.byVowel.get(primary.stressedVowel) ?? [];
  let vowelScanned = 0;
  for (const candidateWord of vowelBucket) {
    if (candidateWord === norm || perfectSet.has(candidateWord) || slantSet.has(candidateWord)) continue;
    if (candidateWord.includes("'")) continue;
    const candidateEntry = dict.byWord.get(candidateWord)?.[0];
    if (!candidateEntry) continue;
    if (candidateEntry.syllables > Math.max(3, primary.syllables + 1)) continue;
    slantSet.add(candidateWord);
    const sameEndBonus = getFinalSyllableTail(candidateEntry.phonemes) === endSyl ? 30 : 0;
    const sylDiffPenalty = Math.abs(candidateEntry.syllables - primary.syllables) * 5;
    slantScored.push({
      score: 20 + sameEndBonus - sylDiffPenalty,
      item: {
        word: candidateWord,
        syllables: candidateEntry.syllables,
        phonemes: candidateEntry.phonemes,
        rhymeTail: candidateEntry.rhymeTail,
        matchType: 'slant',
      },
    });
    vowelScanned += 1;
    if (vowelScanned >= limit * 6) break;
  }

  slantScored.sort(
    (a, b) =>
      b.score - a.score ||
      a.item.syllables - b.item.syllables ||
      a.item.word.length - b.item.word.length ||
      a.item.word.localeCompare(b.item.word)
  );

  const slantRhymes = slantScored.slice(0, Math.floor(limit / 2)).map((s) => s.item);

  return {
    requestId,
    query: norm,
    entry: primary,
    perfectRhymes: limitedPerfectRhymes,
    slantRhymes,
  };
}

const ADVANCED_CANDIDATE_RE = /^[a-z]+$/;

/**
 * Rhyme search driven by the user's advanced settings: scans every dictionary
 * word and keeps those with a pronunciation that fits the query's sound pattern.
 * `pronunciations` picks which of the query's pronunciations to use (indexes
 * into its dictionary entries); by default every one is used.
 */
export function findAdvancedRhymes(
  dict: ParsedDictionary,
  query: string,
  settings: AdvancedRhymeSettings,
  requestId = 1,
  limit = 1500,
  pronunciations?: number[]
): RhymeSearchResult {
  const norm = normalizeToken(query);
  const entries = norm ? lookupWordEntries(dict, norm) : [];
  const primary = entries[0] ?? null;
  const empty: RhymeSearchResult = {
    requestId,
    query: norm || query,
    entry: primary,
    perfectRhymes: [],
    slantRhymes: [],
    advanced: { pattern: [], total: 0, matches: [], pronunciations: entries.map((e) => e.phonemes), used: [] },
  };
  if (!primary) return { ...empty, advanced: null };

  let used = (pronunciations ?? [])
    .filter((i) => Number.isInteger(i) && i >= 0 && i < entries.length);
  if (used.length === 0) used = entries.map((_, i) => i);
  const patterns = used.flatMap((i) =>
    buildPatterns(entries[i].phonemes, settings)
      .filter((pattern) => pattern.length > 0)
      .map((pattern) => ({ entry: entries[i], pattern }))
  );
  const base = { ...empty.advanced!, used };
  if (patterns.length === 0) return { ...empty, advanced: base };

  const excluded = excludedTypes(settings.rhymeFilter);
  const typeRank = new Map(RHYME_TYPES.map((t, i) => [t, i]));
  const hasInfo = dict.info.size > 0;
  const queryStress = new Set(used.map((i) => stressMap(entries[i].phonemes)));
  const querySyllables = new Set(used.map((i) => entries[i].syllables));
  const matches: AdvancedRhymeMatch[] = [];

  for (const [word, wordEntries] of dict.byWord) {
    if (word === norm || !ADVANCED_CANDIDATE_RE.test(word)) continue;
    const info = dict.info.get(word);
    if (hasInfo) {
      if (settings.safety === 'clean' && info?.explicit) continue;
      if (settings.commonness === 'common' && !(info?.rank !== undefined && info.rank <= COMMON_RANK)) continue;
      if (settings.commonness === 'known' && info?.rank === undefined) continue;
      if (settings.pos !== 'any' && !(info?.pos ?? '').includes(settings.pos)) continue;
    }
    let best: AdvancedRhymeMatch | null = null;
    for (const cand of wordEntries) {
      const candStress = stressMap(cand.phonemes);
      if (settings.stressFilter === 'samePattern' && !queryStress.has(candStress)) continue;
      if (settings.stressFilter === 'sameSyllables' && !querySyllables.has(cand.syllables)) continue;
      for (const { entry, pattern } of patterns) {
        if (!matchesPattern(pattern, cand.phonemes, settings)) continue;
        const type = classifyRhyme(norm, entry.phonemes, word, cand.phonemes);
        if (excluded.has(type)) continue;
        if (!best || typeRank.get(type)! < typeRank.get(best.type)!) {
          best = {
            word,
            syllables: cand.syllables,
            phonemes: cand.phonemes,
            type,
            stress: candStress,
            rank: info?.rank,
            pos: info?.pos ?? '',
          };
        }
      }
    }
    if (best) matches.push(best);
  }

  // Homophones and re-spellings go last: they are rarely what a writer wants
  const sortRank = (t: AdvancedRhymeMatch['type']) => (t === 'identical' ? 99 : typeRank.get(t)!);
  matches.sort(
    (a, b) =>
      sortRank(a.type) - sortRank(b.type) ||
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      a.word.localeCompare(b.word)
  );

  return {
    ...empty,
    advanced: {
      ...base,
      pattern: patterns[0].pattern,
      total: matches.length,
      matches: matches.slice(0, limit),
    },
  };
}
