# Six more # lines, and a # menu

## Why
`#use-words` showed that a line in the lyrics can help you write without being lyrics.
This adds six more, and a menu so nobody has to remember them.

## What you'll see
| Line | What it does |
| --- | --- |
| `#use-words [shield, noodles]` | As before: red until used, then grey and crossed out. |
| `#avoid-words [money, baby]` | A word turns red once the lyrics use it, in the list and in the lyrics. |
| `#rhyme-with [night, gold]` | Red until a lyric line ends in a rhyme for it, then grey and crossed out. |
| `#topic [Family reunion chaos]` | Keeps the topic in view, as a label. |
| `#bars [16]` | Shows `6 / 16` after the line. Green once you get there. |
| `#syllables [8-10]` | Says which lyric lines are too short or too long. |
| `#note [fix the hook later]` | A grey reminder. |

Typing `#` at the start of a line opens a menu of all seven. Picking one writes
`#tag []` with the cursor in the brackets.

**Put in pad** writes the topic above the words, as one undo step.

## Rules
- Capitals and spaces in front of the tag don't matter. The brackets are optional.
- None of these lines is lyrics: they add nothing to counts, rhymes, suggested titles or
  section highlighting, and Copy Lyrics and the HTML export leave them out. Saved writings
  keep them, and everyone on a shared pad sees them.
- A line starting with any other `#word` is ordinary lyrics.
- Several word lists of one kind all apply. For `#bars` and `#syllables` the first one with
  a valid value applies; the others do nothing.
- `#avoid-words` finds words the way `#use-words` does: whole words, ignoring capitals and
  accents, and "ferris wheel" can be one entry.
- `#rhyme-with` goes by the End rhymes mode: the same sounds from the last stressed vowel
  ("night" / "midnight"), or a two-syllable near rhyme across two words ("needy" / "need me").
  The same word is not a rhyme for itself. An entry of several words rhymes by its end.
- `#bars` counts every lyric line that is not empty. Section headers don't count.
- `#syllables` takes one number or a range, and goes by the counts in the Syllable Margins.
- Put in pad replaces the first `#topic` and the first `#use-words` line where they stand.
  Pressing it again without changes does nothing.

## How
1. `src/freestyle/hashLines.ts` (was `useWords.ts`): one table of tags. Everything that
   skips these lines asks `isHashLine`; the menu is made from the same table. It also reads
   the lists, targets and marks, and places the prompt. No editor, so it can be tested.
2. `src/phonetics/engine.ts`: each analysis also says which `#rhyme-with` words have their
   rhyme. This stays in the worker, where the dictionary is. The answer goes by word, not by
   column, and the editor finds the columns itself in the text of the moment. A late answer
   can therefore never mark the wrong place. No answer yet: no mark.
3. `src/components/LyricMonacoEditor.tsx`: word marks, topic, note and bar count are drawn on
   each change. Lines outside the syllable range get an orange edge and `6 syl, too short`,
   in place of the plain counter if that is on. That is drawn when an analysis arrives, and
   only on lines that still have the text that was analysed.
4. `src/freestyle/hashMenu.ts`: Monaco's own suggestions. Only the suggest part of Monaco is
   added to the bundle.
5. `src/shared/textSync.ts`: a caret steps below all # lines someone inserts at it.

## Checking it
`bun run lint`, `bun run test`, `bun run build`, a `VERCEL=1` build, and a browser run at
desktop and phone size with two people on a shared pad.

## Not included
Going live.
