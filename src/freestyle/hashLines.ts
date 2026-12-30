/**
 * Lines in the lyrics that start with a tag, such as `#use-words [shield, noodles]`.
 * They help with the writing and are not lyrics themselves. Pure helpers so they can
 * be tested without the editor.
 */

/** Every tag, in the order the # menu lists them. */
export const HASH_TAGS = [
  { tag: 'use-words', hint: 'words to fit in' },
  { tag: 'avoid-words', hint: 'words to leave out' },
  { tag: 'rhyme-with', hint: 'words to rhyme with' },
  { tag: 'topic', hint: 'what it is about' },
  { tag: 'bars', hint: 'lines to write, like 16' },
  { tag: 'syllables', hint: 'per line, like 8-10' },
  { tag: 'note', hint: 'a reminder' },
] as const;

export type HashTag = (typeof HASH_TAGS)[number]['tag'];
type WordListTag = 'use-words' | 'avoid-words' | 'rhyme-with';

const TAG = new RegExp(
  `^\\s*#(${HASH_TAGS.map(({ tag }) => tag).join('|')})(?![\\p{L}\\p{N}\\p{M}_-])`,
  'iu'
);
const SECTION_HEADER = /^\s*\[[^\]]+\]\s*$/;
const LETTERS = String.raw`(?:[\p{L}\p{N}]\p{M}*)+`;
const WORD = new RegExp(`${LETTERS}(?:['’]${LETTERS})*`, 'gu');

/** A stretch of one line. Columns are 1-based, like Monaco's. */
export interface LineSpan {
  lineNumber: number;
  startColumn: number;
  endColumn: number;
}

/** How a stretch of text is marked: still to do, done, used but unwanted, or by its tag. */
export interface HashMark extends LineSpan {
  kind: 'todo' | 'done' | 'avoid' | 'topic' | 'note';
}

export interface ListedWord extends LineSpan {
  /** The words of the entry, lower case and without accents. */
  key: string;
}

export interface LineEdit extends LineSpan {
  text: string;
}

function tagOf(line: string): HashTag | null {
  return (TAG.exec(line)?.[1].toLowerCase() as HashTag | undefined) ?? null;
}

export function isHashLine(line: string): boolean {
  return TAG.test(line);
}

export function isLyricLine(line: string): boolean {
  return !isHashLine(line) && !SECTION_HEADER.test(line);
}

const splitLines = (text: string) => text.split(/\r?\n/);

/** Without capitals and accents, because not every keyboard has "jalapeño". */
export function plainText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'").toLowerCase();
}

interface PlacedWord {
  word: string;
  start: number;
  end: number;
}

function wordsIn(text: string): PlacedWord[] {
  return Array.from(text.matchAll(WORD), (match) => ({
    word: plainText(match[0]),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** What stands in the brackets, or after the tag if there are none. */
function contentOf(line: string): { text: string; start: number } {
  const tagEnd = TAG.exec(line)?.[0].length ?? 0;
  const opening = /^[\s:]*(\[\s*)?/.exec(line.slice(tagEnd))!;
  const start = tagEnd + opening[0].length;
  const text = line.slice(start);
  // A topic may have brackets of its own
  const end = tagOf(line) === 'topic' ? text.lastIndexOf(']') : text.indexOf(']');
  return { text: (opening[1] && end >= 0 ? text.slice(0, end) : text).trimEnd(), start };
}

/**
 * Every word on the lists of one kind. Commas separate them, so that "ferris wheel"
 * can be one entry. A list without commas is separated by spaces.
 */
export function readWordList(lines: readonly string[], tag: WordListTag): ListedWord[] {
  return lines.flatMap((line, index) => {
    if (tagOf(line) !== tag) return [];
    const { text, start } = contentOf(line);
    const entries = text.matchAll(text.includes(',') ? /[^,]+/g : /\S+/g);
    return Array.from(entries).flatMap((entry) => {
      // Without the quotes and spaces around it
      const words = wordsIn(entry[0]);
      if (words.length === 0) return [];
      const from = start + entry.index;
      return {
        lineNumber: index + 1,
        startColumn: from + words[0].start + 1,
        endColumn: from + words[words.length - 1].end + 1,
        key: words.map(({ word }) => word).join(' '),
      };
    });
  });
}

/** Every place in the lyrics that has the words of `key` in a row, on one line. */
function findInLyrics(lyrics: ReadonlyMap<number, PlacedWord[]>, key: string): LineSpan[] {
  const wanted = key.split(' ');
  return Array.from(lyrics).flatMap(([lineNumber, words]) =>
    words.flatMap(({ start }, i) =>
      wanted.every((word, k) => words[i + k]?.word === word)
        ? { lineNumber, startColumn: start + 1, endColumn: words[i + wanted.length - 1].end + 1 }
        : []
    )
  );
}

/**
 * What to mark in the text. `rhymeWith` says for each `#rhyme-with` word whether the
 * lyrics rhyme with it. A word it does not have gets no mark.
 */
export function readHashMarks(
  text: string,
  rhymeWith?: ReadonlyMap<string, boolean> | null
): HashMark[] {
  const lines = splitLines(text);
  if (!lines.some(isHashLine)) return [];
  const marks: HashMark[] = [];
  const mark = (kind: HashMark['kind'], { lineNumber, startColumn, endColumn }: LineSpan) =>
    marks.push({ lineNumber, startColumn, endColumn, kind });

  const lyrics = new Map<number, PlacedWord[]>();
  lines.forEach((line, index) => {
    if (isLyricLine(line)) lyrics.set(index + 1, wordsIn(line));
  });

  for (const word of readWordList(lines, 'use-words')) {
    mark(findInLyrics(lyrics, word.key).length > 0 ? 'done' : 'todo', word);
  }
  for (const word of readWordList(lines, 'avoid-words')) {
    const uses = findInLyrics(lyrics, word.key);
    if (uses.length > 0) [word, ...uses].forEach((span) => mark('avoid', span));
  }
  for (const word of readWordList(lines, 'rhyme-with')) {
    const rhymed = rhymeWith?.get(word.key);
    if (rhymed !== undefined) mark(rhymed ? 'done' : 'todo', word);
  }
  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const tag = tagOf(line);
    if (tag === 'note') mark('note', { lineNumber, startColumn: 1, endColumn: line.length + 1 });
    if (tag === 'topic') {
      const { text: topic, start } = contentOf(line);
      if (topic) mark('topic', { lineNumber, startColumn: start + 1, endColumn: start + topic.length + 1 });
    }
  });
  return marks;
}

/** What `parse` makes of the first line with this tag that it accepts. */
function firstValid<T>(
  lines: readonly string[],
  tag: HashTag,
  parse: (content: string) => T | null
): { lineNumber: number; value: T } | null {
  for (const [index, line] of lines.entries()) {
    const value = tagOf(line) === tag ? parse(contentOf(line).text) : null;
    if (value !== null) return { lineNumber: index + 1, value };
  }
  return null;
}

/** The first valid `#bars` target, and how many lyric lines there are. */
export function readBarCount(
  text: string
): { lineNumber: number; count: number; target: number } | null {
  const lines = splitLines(text);
  const target = firstValid(lines, 'bars', (content) =>
    /^\d+$/.test(content) && Number(content) > 0 ? Number(content) : null
  );
  return (
    target && {
      lineNumber: target.lineNumber,
      count: lines.filter((line) => line.trim() && isLyricLine(line)).length,
      target: target.value,
    }
  );
}

export interface SyllableRange {
  min: number;
  max: number;
}

/** The first valid `#syllables` range. For a single number, both ends are that number. */
export function readSyllableRange(lines: readonly string[]): SyllableRange | null {
  const range = firstValid(lines, 'syllables', (content) => {
    const match = /^(\d+)(?:\s*[-–—]\s*(\d+))?$/.exec(content);
    const min = Number(match?.[1] ?? 0);
    const max = Number(match?.[2] ?? min);
    return min > 0 && max >= min ? { min, max } : null;
  });
  return range?.value ?? null;
}

export function syllableVerdict(
  { min, max }: SyllableRange,
  syllables: number
): 'too short' | 'too long' | null {
  if (syllables < min) return 'too short';
  return syllables > max ? 'too long' : null;
}

/**
 * The edits that write a topic and words: over the first line of each kind, or else at
 * the top, with the topic above the words. None if the text has them already.
 */
export function placePrompt(text: string, topic: string, words: readonly string[]): LineEdit[] {
  const lines = splitLines(text);
  const topicLine = `#topic [${topic.trim().replace(/\s+/g, ' ')}]`;
  const wordsLine = `#use-words [${words.join(', ')}]`;
  const topicAt = lines.findIndex((line) => tagOf(line) === 'topic');
  const wordsAt = lines.findIndex((line) => tagOf(line) === 'use-words');

  /** The new text of each line that changes. */
  const next = new Map<number, string>();
  if (topicAt >= 0) next.set(topicAt, topicLine);
  if (wordsAt >= 0) next.set(wordsAt, wordsLine);
  if (wordsAt < 0) {
    if (topicAt >= 0 && lines.slice(0, topicAt).every(isHashLine)) {
      next.set(topicAt, `${topicLine}\n${wordsLine}`);
    } else {
      next.set(0, `${wordsLine}\n${next.get(0) ?? lines[0]}`);
    }
  }
  if (topicAt < 0) next.set(0, `${topicLine}\n${next.get(0) ?? lines[0]}`);

  return Array.from(next).flatMap(([index, after]) => {
    const before = lines[index];
    if (after === before) return [];
    const edit = { lineNumber: index + 1, startColumn: 1, endColumn: before.length + 1, text: after };
    // Leave a line that stays the same alone: someone's cursor may be on it
    if (after.endsWith(`\n${before}`)) {
      return { ...edit, endColumn: 1, text: after.slice(0, after.length - before.length) };
    }
    if (after.startsWith(`${before}\n`)) {
      return { ...edit, startColumn: edit.endColumn, text: after.slice(before.length) };
    }
    return edit;
  });
}

/** The lyrics without the # lines, for copying. */
export function stripHashLines(text: string): string {
  const lines = splitLines(text);
  const kept = lines.filter((line) => !isHashLine(line));
  if (kept.length === lines.length) return text;
  return kept.join(text.includes('\r\n') ? '\r\n' : '\n');
}
