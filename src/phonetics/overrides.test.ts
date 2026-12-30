import test from 'node:test';
import assert from 'node:assert/strict';
import { HASH_TAGS } from '../freestyle/hashLines';
import { dictionary as cmuRawDictionary } from 'cmu-pronouncing-dictionary';
import { analyzeLyrics, buildParsedDictionary } from './engine';
import {
  addManualHighlightSpans,
  applyHighlightOverrides,
  getLineTargetSpans,
  getSectionForLine,
  getTargetHighlightState,
  parseLyricSections,
  removeHighlightsAtSpans,
  suppressGroupHighlights,
} from './overrides';

const dict = buildParsedDictionary(cmuRawDictionary);

test('user can add manual highlights and override or replace existing colors', () => {
  const lyrics = [
    'so i rose and grew balls and told these hoes to screw off.',
    'huant the studios when im gone.',
  ].join('\n');

  const base = analyzeLyrics(dict, lyrics, { mode: 'internal', filterStopwords: true });

  // Add manual Amber highlight (colorIndex 1) to "gone" (line 2, cols 28..32)
  const goneCol = lyrics.split('\n')[1].indexOf('gone') + 1;
  const added = addManualHighlightSpans(
    [],
    [],
    [{ lineNumber: 2, startColumn: goneCol, endColumn: goneCol + 4, text: 'gone' }],
    1
  );

  const merged = applyHighlightOverrides(base, added.manualHighlights, added.suppressedHighlights);
  assert.ok(merged);

  const customGroup = merged.rhymeGroups.find((g) => g.isCustom);
  assert.ok(customGroup, 'Expected custom highlight group');
  assert.equal(customGroup.colorIndex, 1);
  assert.equal(customGroup.tokens[0].word, 'gone');

  const targetState = getTargetHighlightState(merged, added.manualHighlights, [
    { lineNumber: 2, startColumn: goneCol, endColumn: goneCol + 4, text: 'gone' },
  ]);
  assert.equal(targetState.isHighlighted, true);
  assert.equal(targetState.activeColorIndex, 1);
});

test('user can remove automatic phonetic highlights and manual highlights independently', () => {
  const lyrics = [
    'so i rose and grew balls and told these hoes to screw off.',
    'huant the studios when im gone.',
  ].join('\n');

  const base = analyzeLyrics(dict, lyrics, { mode: 'internal', filterStopwords: true });
  const owzBefore = base.rhymeGroups.find((g) => g.rhymeKey === 'OW Z');
  assert.ok(owzBefore);
  assert.equal(owzBefore.tokens.length, 3); // rose, hoes, studios

  // Remove highlight from "studios"
  const studioTok = owzBefore.tokens.find((t) => t.word === 'studios')!;
  const removed = removeHighlightsAtSpans([], [], base.rhymeGroups, [
    {
      lineNumber: studioTok.lineNumber,
      startColumn: studioTok.startColumn,
      endColumn: studioTok.endColumn,
      text: studioTok.word,
    },
  ]);

  const merged = applyHighlightOverrides(
    base,
    removed.manualHighlights,
    removed.suppressedHighlights
  );
  assert.ok(merged);
  const owzAfter = merged.rhymeGroups.find((g) => g.rhymeKey === 'OW Z');
  assert.ok(owzAfter);
  assert.deepEqual(
    owzAfter.tokens.map((t) => t.word),
    ['rose', 'hoes']
  );

  // Removing entire group removes remaining tokens cleanly
  const clearedGroup = suppressGroupHighlights(
    removed.manualHighlights,
    removed.suppressedHighlights,
    owzAfter
  );
  const afterGroupClear = applyHighlightOverrides(
    base,
    clearedGroup.manualHighlights,
    clearedGroup.suppressedHighlights
  );
  assert.ok(afterGroupClear);
  assert.equal(
    afterGroupClear.rhymeGroups.find((g) => g.rhymeKey === 'OW Z'),
    undefined
  );
});

test('parseLyricSections supports [Section] headers and blank-line stanzas for section highlighting and clearing', () => {
  const lyrics = [
    '[Verse 1]',
    'Concrete rain on the windowpane tonight',
    'Chasing pale shadows in the satellite light',
    '',
    '[Chorus]',
    'Hold the line while the city falls asleep',
    'Counting every promise that we never meant to keep',
  ].join('\n');

  const sections = parseLyricSections(lyrics);
  assert.equal(sections.length, 2);
  assert.equal(sections[0].label, 'Verse 1');
  assert.equal(sections[0].spans.length, 2);
  assert.equal(sections[1].label, 'Chorus');
  assert.equal(sections[1].spans.length, 2);

  const chorus = getSectionForLine(sections, 6)!;
  assert.equal(chorus.label, 'Chorus');

  const line5 = getLineTargetSpans(lyrics, 6);
  assert.equal(line5[0].text, 'Hold the line while the city falls asleep');

  const base = analyzeLyrics(dict, lyrics, { mode: 'internal', filterStopwords: true });
  const secHighlighted = addManualHighlightSpans([], [], chorus.spans, 2);
  const merged = applyHighlightOverrides(
    base,
    secHighlighted.manualHighlights,
    secHighlighted.suppressedHighlights,
    true
  )!;
  const custom = merged.rhymeGroups.find((g) => g.isCustom);
  assert.ok(custom);
  assert.equal(custom.tokens.length, 2);

  // Clear highlights in Chorus only -> Verse 1 retains tonight / light
  const clearedChorus = removeHighlightsAtSpans(
    secHighlighted.manualHighlights,
    secHighlighted.suppressedHighlights,
    base.rhymeGroups,
    chorus.spans
  );
  const afterChorusClear = applyHighlightOverrides(
    base,
    clearedChorus.manualHighlights,
    clearedChorus.suppressedHighlights,
    true
  )!;
  assert.equal(afterChorusClear.rhymeGroups.find((g) => g.isCustom), undefined);
  assert.ok(afterChorusClear.rhymeGroups.some((g) => g.rhymeKey === 'AY T'));

  // Clear All disables auto highlights cleanly while still allowing new manual highlights
  const clearedAll = applyHighlightOverrides(base, [], [], false)!;
  assert.equal(clearedAll.rhymeGroups.length, 0);
  assert.equal(clearedAll.stats.rhymingWordCount, 0);
});

test('parseLyricSections leaves # lines out of sections', () => {
  for (const { tag } of HASH_TAGS) {
    const line = `#${tag} [8, noodles]`;
    const [stanza, ...others] = parseLyricSections(`${line}\nOne\n${line}\nTwo`);
    assert.equal(others.length, 0);
    assert.equal(stanza.startLine, 2);
    assert.deepEqual(stanza.spans.map((s) => s.text), ['One', 'Two']);

    const sections = parseLyricSections(`${line}\n[Verse 1]\nOne`);
    assert.deepEqual(sections.map((s) => s.label), ['Verse 1']);
  }
});
