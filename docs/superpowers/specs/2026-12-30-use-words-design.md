# Track the dropped words in the editor

## Why
The dropped words sit above the editor. While writing, you can't see at a glance which ones
you have used.

## What you'll see
A **Put in pad** button next to **New words**. It writes this line at the top of the pad:

    #use-words [shield, noodles, referee]

- Not used yet: the word is highlighted red.
- Used anywhere in your lyrics: the word is greyed out and crossed out.
- It updates as you type.

## Rules
- Tapping the button again replaces the list in the first `#use-words` line.
- You can also type the line yourself, with or without the square brackets.
- A word counts when it matches a whole word, ignoring capitals. "noodle" does not count
  for "noodles". Words on `#use-words` lines and section headers like `[Chorus]` don't count.
- A `#use-words` line adds nothing to lines, words, syllables or rhymes.
- Copy Lyrics and the HTML export leave it out. Saved writings keep it.
- Undo removes what the button wrote.
- On the shared pad everyone sees the line. Two people tapping at the same moment could
  make two lines; delete one.
- Other lines starting with `#` are ordinary lyrics.

## Approaches
1. **Button next to New words (picked).** You decide when the list changes.
2. Automatic on every drop. The list would change while you write.
3. Typed only. You would copy the words by hand.

## Changes
1. `src/freestyle/useWords.ts` (new): read `#use-words` lines, find which words are used,
   write the line, and strip it for copying. Tests first, in `useWords.test.ts`.
2. `src/phonetics/engine.ts`: `tokenizeLyrics` skips these lines, as it does section
   headers. One test.
3. `src/components/LyricMonacoEditor.tsx`: a second Monaco decorations collection for the
   red and crossed-out styles, and a `setUseWords` method that edits through the editor.
4. `src/index.css`: the two styles, for dark and light.
5. `src/components/FreestylePanel.tsx` and `src/App.tsx`: the button, and leaving the line
   out of Copy Lyrics and the export.

## Checking it
`bun run lint`, `bun run test`, `bun run build`, and a browser run: put words in the pad,
type one, and check it crosses out; then the same with two tabs on a shared pad.

## Not included
Going live. The work stays on branch `ccr-ebe244ea-524jpy` until you've tried it and said
to publish.
