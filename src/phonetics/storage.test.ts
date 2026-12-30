import test from 'node:test';
import assert from 'node:assert/strict';
import { HASH_TAGS } from '../freestyle/hashLines';
import { dictionary as cmuRawDictionary } from 'cmu-pronouncing-dictionary';
import { analyzeLyrics, buildParsedDictionary } from './engine';
import { applyHighlightOverrides } from './overrides';
import {
  deleteSavedWriting,
  parseImportedWriting,
  renderHighlightedHtml,
  renameSavedWriting,
  serializeWritingExport,
  suggestWritingTitle,
  upsertSavedWriting,
} from './storage';

test('upsertSavedWriting, renameSavedWriting, and deleteSavedWriting persist lyrics and highlights', () => {
  const { list, saved } = upsertSavedWriting(
    [],
    {
      title: 'Midnight Verse',
      lyrics: 'so i rose and grew balls\nhuant the studios when im gone.',
      mode: 'internal',
      filterStopwords: true,
      autoHighlightsEnabled: false,
      manualHighlights: [
        {
          id: 'm1',
          lineNumber: 2,
          startColumn: 28,
          endColumn: 32,
          text: 'gone',
          colorIndex: 1,
        },
      ],
      suppressedHighlights: [
        {
          id: 's1',
          lineNumber: 1,
          startColumn: 6,
          endColumn: 10,
          text: 'rose',
        },
      ],
    },
    1000
  );

  assert.equal(list.length, 1);
  assert.equal(saved.title, 'Midnight Verse');
  assert.equal(saved.autoHighlightsEnabled, false);
  assert.equal(saved.manualHighlights.length, 1);
  assert.equal(saved.suppressedHighlights.length, 1);

  const renamed = renameSavedWriting(list, saved.id, 'Midnight Verse v2', 2000);
  assert.equal(renamed[0].title, 'Midnight Verse v2');

  const afterDelete = deleteSavedWriting(renamed, saved.id);
  assert.equal(afterDelete.length, 0);
});

test('portable JSON export/import round-trips highlights safely and HTML export escapes untrusted markup', () => {
  const { saved } = upsertSavedWriting(
    [],
    {
      title: '<script>alert(1)</script> Track',
      lyrics: 'Chasing pale shadows\nTracing old echoes',
      mode: 'internal',
      filterStopwords: true,
      autoHighlightsEnabled: true,
      manualHighlights: [
        {
          id: 'm1',
          lineNumber: 1,
          startColumn: 9,
          endColumn: 13,
          text: 'pale',
          colorIndex: 0,
        },
      ],
      suppressedHighlights: [],
    },
    5000
  );

  const exportedJson = serializeWritingExport(saved);
  const reimported = parseImportedWriting(exportedJson);
  assert.ok(reimported);
  assert.equal(reimported.lyrics, saved.lyrics);
  assert.equal(reimported.manualHighlights.length, 1);
  assert.equal(reimported.manualHighlights[0].text, 'pale');

  assert.equal(parseImportedWriting('{"bad":true}'), null);

  const dict = buildParsedDictionary(cmuRawDictionary);
  const base = analyzeLyrics(dict, saved.lyrics, { mode: 'internal' });
  const merged = applyHighlightOverrides(
    base,
    saved.manualHighlights,
    saved.suppressedHighlights,
    saved.autoHighlightsEnabled
  );
  const html = renderHighlightedHtml(saved.title, saved.lyrics, merged);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('<mark class="hl"'));
  assert.ok(html.includes('pale'));
});

test('# lines are saved, but not used as a title or put in the HTML export', () => {
  const tags = HASH_TAGS.map(({ tag }) => `#${tag} [shadows, noodles]`).join('\n');
  const lyrics = `${tags}\nChasing pale shadows\nTracing old echoes`;
  assert.equal(suggestWritingTitle(lyrics), 'Chasing pale shadows');
  assert.equal(suggestWritingTitle(tags, 2), 'Untitled 3');

  const draft = {
    title: '',
    lyrics,
    mode: 'internal' as const,
    filterStopwords: true,
    autoHighlightsEnabled: false,
    manualHighlights: [
      { id: 'm1', lineNumber: HASH_TAGS.length + 1, startColumn: 9, endColumn: 13, text: 'pale', colorIndex: 0 },
    ],
    suppressedHighlights: [],
  };
  const { saved } = upsertSavedWriting([], draft);
  assert.equal(saved.lyrics, lyrics);

  const dict = buildParsedDictionary(cmuRawDictionary);
  const merged = applyHighlightOverrides(analyzeLyrics(dict, lyrics), saved.manualHighlights, [], false);
  const html = renderHighlightedHtml(saved.title, lyrics, merged);
  for (const { tag } of HASH_TAGS) assert.ok(!html.includes(`#${tag}`));
  assert.ok(!html.includes('noodles'));
  assert.match(html, /<div class="line">Chasing <mark [^>]*>pale<\/mark> shadows<\/div>/);
  assert.ok(html.includes('<div class="line">Tracing old echoes</div>'));
});
