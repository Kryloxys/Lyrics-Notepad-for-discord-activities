/**
 * The `#use-words [shield, noodles]` checklist: a line in the lyrics that lists
 * words to work in. Pure helpers so they can be tested without the editor.
 */

const TAG = /^\s*#use-words(?![\w-])/i;
const SECTION_HEADER = /^\s*\[[^\]]+\]\s*$/;
const WORD = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu;

/** A listed word and where it stands. Columns are 1-based, like Monaco's. */
export interface UseWord {
  lineNumber: number;
  startColumn: number;
  endColumn: number;
  /** Whether the lyrics have it. */
  used: boolean;
}

/** Replaces the start of a line, up to `endColumn`, with `text`. */
export interface UseWordsEdit {
  lineNumber: number;
  endColumn: number;
  text: string;
}

export function isUseWordsLine(line: string): boolean {
  return TAG.test(line);
}

/**
 * The words in a text with a space around each, so that one text can be looked up
 * in another by whole words. Capitals and accents are left out, because not every
 * keyboard has "jalapeño".
 */
function wordsIn(text: string): string {
  const plain = text.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'").toLowerCase();
  return ` ${(plain.match(WORD) ?? []).join(' ')} `;
}

/**
 * Every word on the `#use-words` lines. Commas separate them, so that "ferris wheel"
 * can be one entry. A list without commas is separated by spaces.
 */
export function readUseWords(text: string): UseWord[] {
  const lines = text.split(/\r?\n/);
  if (!lines.some(isUseWordsLine)) return [];
  const lyrics = lines
    .filter((line) => !isUseWordsLine(line) && !SECTION_HEADER.test(line))
    .map(wordsIn);

  return lines.flatMap((line, index) => {
    const tag = TAG.exec(line);
    if (!tag) return [];
    const list = line.slice(tag[0].length).replace(/\].*$/, '');
    const entries = list.matchAll(list.includes(',') ? /[^,]+/g : /\S+/g);
    return Array.from(entries).flatMap((entry) => {
      // Without the brackets, quotes and spaces around it
      const word = /[\p{L}\p{N}](?:.*[\p{L}\p{N}\p{M}])?/u.exec(entry[0]);
      if (!word) return [];
      const startColumn = tag[0].length + entry.index + word.index + 1;
      const wanted = wordsIn(word[0]);
      return {
        lineNumber: index + 1,
        startColumn,
        endColumn: startColumn + word[0].length,
        used: lyrics.some((words) => words.includes(wanted)),
      };
    });
  });
}

/** Where and how to write a list: over the first one, or else on a new line at the top. */
export function placeUseWords(text: string, words: readonly string[]): UseWordsEdit {
  const list = `#use-words [${words.join(', ')}]`;
  const lines = text.split(/\r?\n/);
  const index = lines.findIndex(isUseWordsLine);
  return index < 0
    ? { lineNumber: 1, endColumn: 1, text: `${list}\n` }
    : { lineNumber: index + 1, endColumn: lines[index].length + 1, text: list };
}

/** The lyrics without the lists, for copying. */
export function stripUseWords(text: string): string {
  const lines = text.split(/\r?\n/);
  const kept = lines.filter((line) => !isUseWordsLine(line));
  if (kept.length === lines.length) return text;
  return kept.join(text.includes('\r\n') ? '\r\n' : '\n');
}
