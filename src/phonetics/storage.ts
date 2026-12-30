import { isUseWordsLine } from '../freestyle/useWords';
import { getRhymeColor } from './palette';
import { spansOverlap } from './overrides';
import type {
  HighlightSpan,
  LyricAnalysisResult,
  ManualHighlight,
  RhymeMode,
} from './types';

export interface SavedWriting {
  id: string;
  title: string;
  lyrics: string;
  mode: RhymeMode;
  filterStopwords: boolean;
  autoHighlightsEnabled: boolean;
  manualHighlights: ManualHighlight[];
  suppressedHighlights: HighlightSpan[];
  updatedAt: number;
}

export interface SaveWritingDraft {
  id?: string;
  title: string;
  lyrics: string;
  mode: RhymeMode;
  filterStopwords: boolean;
  autoHighlightsEnabled: boolean;
  manualHighlights: ManualHighlight[];
  suppressedHighlights: HighlightSpan[];
}

export function suggestWritingTitle(lyrics: string, existingCount = 0): string {
  const lines = lyrics.split(/\r?\n/);
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^\[[^\]]+\]$/.test(trimmed) || isUseWordsLine(trimmed)) continue;
    const words = trimmed.split(/\s+/).slice(0, 5).join(' ');
    return words.length > 36 ? words.slice(0, 36).trimEnd() + '...' : words;
  }
  return `Untitled ${existingCount + 1}`;
}

/** Always later than the version it replaces, even if that came from a fast clock. */
function nextUpdatedAt(previous: SavedWriting | undefined, now: number): number {
  return previous ? Math.max(now, previous.updatedAt + 1) : now;
}

export function upsertSavedWriting(
  existing: SavedWriting[],
  draft: SaveWritingDraft,
  now = Date.now()
): { list: SavedWriting[]; saved: SavedWriting } {
  const cleanTitle = draft.title.trim() || suggestWritingTitle(draft.lyrics, existing.length);
  const existingItem = draft.id ? existing.find((w) => w.id === draft.id) : undefined;
  const id =
    existingItem?.id ??
    `writing-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const saved: SavedWriting = {
    id,
    title: cleanTitle,
    lyrics: draft.lyrics,
    mode: draft.mode,
    filterStopwords: draft.filterStopwords,
    autoHighlightsEnabled: draft.autoHighlightsEnabled,
    manualHighlights: draft.manualHighlights.map((m) => ({ ...m })),
    suppressedHighlights: draft.suppressedHighlights.map((s) => ({ ...s })),
    updatedAt: nextUpdatedAt(existingItem, now),
  };

  const without = existing.filter((w) => w.id !== id);
  const list = [saved, ...without].sort((a, b) => b.updatedAt - a.updatedAt);
  return { list, saved };
}

export function renameSavedWriting(
  existing: SavedWriting[],
  id: string,
  nextTitle: string,
  now = Date.now()
): SavedWriting[] {
  const clean = nextTitle.trim();
  if (!clean) return existing;
  return existing
    .map((w) => (w.id === id ? { ...w, title: clean, updatedAt: nextUpdatedAt(w, now) } : w))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function deleteSavedWriting(
  existing: SavedWriting[],
  id: string
): SavedWriting[] {
  return existing.filter((w) => w.id !== id);
}

export function serializeWritingExport(writing: SavedWriting): string {
  return JSON.stringify(
    {
      format: 'cadence-writing-v1',
      writing,
    },
    null,
    2
  );
}

type WritingFields = Omit<SavedWriting, 'id' | 'updatedAt'>;

/**
 * Validates untrusted writing data (imported files, cloud sync) and copies only
 * known fields, so malformed or hostile input cannot leak into app state.
 */
function coerceWritingFields(value: unknown): WritingFields | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.lyrics !== 'string') return null;

  const modeRaw = candidate.mode;
  const mode: RhymeMode =
    modeRaw === 'internal' ||
    modeRaw === 'end' ||
    modeRaw === 'multisyllable' ||
    modeRaw === 'assonance'
      ? modeRaw
      : 'internal';

  const manualHighlights: ManualHighlight[] = Array.isArray(candidate.manualHighlights)
    ? candidate.manualHighlights
        .filter(
          (m): m is ManualHighlight =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof (m as ManualHighlight).lineNumber === 'number' &&
            typeof (m as ManualHighlight).startColumn === 'number' &&
            typeof (m as ManualHighlight).endColumn === 'number' &&
            typeof (m as ManualHighlight).text === 'string' &&
            typeof (m as ManualHighlight).colorIndex === 'number'
        )
        .map((m, idx) => ({
          id: typeof m.id === 'string' && m.id ? m.id : `imp-m-${idx}`,
          lineNumber: m.lineNumber,
          startColumn: m.startColumn,
          endColumn: m.endColumn,
          text: m.text,
          colorIndex: m.colorIndex,
        }))
    : [];

  const suppressedHighlights: HighlightSpan[] = Array.isArray(
    candidate.suppressedHighlights
  )
    ? candidate.suppressedHighlights
        .filter(
          (s): s is HighlightSpan =>
            Boolean(s) &&
            typeof s === 'object' &&
            typeof (s as HighlightSpan).lineNumber === 'number' &&
            typeof (s as HighlightSpan).startColumn === 'number' &&
            typeof (s as HighlightSpan).endColumn === 'number' &&
            typeof (s as HighlightSpan).text === 'string'
        )
        .map((s, idx) => ({
          id: typeof s.id === 'string' && s.id ? s.id : `imp-s-${idx}`,
          lineNumber: s.lineNumber,
          startColumn: s.startColumn,
          endColumn: s.endColumn,
          text: s.text,
        }))
    : [];

  return {
    title:
      typeof candidate.title === 'string' && candidate.title.trim()
        ? candidate.title.trim()
        : suggestWritingTitle(candidate.lyrics),
    lyrics: candidate.lyrics,
    mode,
    filterStopwords:
      typeof candidate.filterStopwords === 'boolean'
        ? candidate.filterStopwords
        : true,
    autoHighlightsEnabled:
      typeof candidate.autoHighlightsEnabled === 'boolean'
        ? candidate.autoHighlightsEnabled
        : true,
    manualHighlights,
    suppressedHighlights,
  };
}

export function parseImportedWriting(rawJson: string): SavedWriting | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const candidate =
      parsed && typeof parsed === 'object' && parsed.writing && typeof parsed.writing === 'object'
        ? parsed.writing
        : parsed;

    const fields = coerceWritingFields(candidate);
    if (!fields) return null;

    return {
      id: `writing-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ...fields,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Validates a writing that keeps its identity (e.g. one synced from another
 * device). Unlike imports, the id and updatedAt are preserved.
 */
export function sanitizeStoredWriting(value: unknown): SavedWriting | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !candidate.id) return null;
  if (typeof candidate.updatedAt !== 'number' || !Number.isFinite(candidate.updatedAt)) {
    return null;
  }
  const fields = coerceWritingFields(candidate);
  if (!fields) return null;
  return {
    id: candidate.id,
    title: fields.title,
    lyrics: fields.lyrics,
    mode: fields.mode,
    filterStopwords: fields.filterStopwords,
    autoHighlightsEnabled: fields.autoHighlightsEnabled,
    manualHighlights: fields.manualHighlights,
    suppressedHighlights: fields.suppressedHighlights,
    updatedAt: candidate.updatedAt,
  };
}

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderHighlightedHtml(
  title: string,
  lyrics: string,
  analysis: LyricAnalysisResult | null
): string {
  const lines = lyrics.split(/\r?\n/);

  interface FlatHighlight {
    startColumn: number;
    endColumn: number;
    colorIndex: number;
  }

  const byLine = new Map<number, FlatHighlight[]>();
  if (analysis) {
    for (const group of analysis.rhymeGroups) {
      for (const tok of group.tokens) {
        const list = byLine.get(tok.lineNumber) ?? [];
        // Avoid overlapping exported spans on the same line
        if (!list.some((item) => spansOverlap(
          { lineNumber: tok.lineNumber, startColumn: item.startColumn, endColumn: item.endColumn },
          tok
        ))) {
          list.push({
            startColumn: tok.startColumn,
            endColumn: tok.endColumn,
            colorIndex: group.colorIndex,
          });
          byLine.set(tok.lineNumber, list);
        }
      }
    }
  }

  const renderedLines = lines
    .flatMap((line, idx) => {
      // Dropped here, not before, so the line numbers still match the highlights
      if (isUseWordsLine(line)) return [];
      const lineNum = idx + 1;
      const highlights = (byLine.get(lineNum) ?? []).sort(
        (a, b) => a.startColumn - b.startColumn
      );
      if (line.trim() === '') {
        return '<div class="line blank">&nbsp;</div>';
      }
      if (/^\s*\[[^\]]+\]\s*$/.test(line)) {
        return `<div class="line section">${escapeHtml(line)}</div>`;
      }
      if (highlights.length === 0) {
        return `<div class="line">${escapeHtml(line)}</div>`;
      }

      let cursor = 0;
      const parts: string[] = [];
      for (const h of highlights) {
        const startIdx = Math.max(cursor, h.startColumn - 1);
        const endIdx = Math.min(line.length, h.endColumn - 1);
        if (startIdx > cursor) {
          parts.push(escapeHtml(line.slice(cursor, startIdx)));
        }
        if (endIdx > startIdx) {
          const hex = getRhymeColor(h.colorIndex).hex;
          parts.push(
            `<mark class="hl" style="background:${hex}38;border:1px solid ${hex}66;">${escapeHtml(
              line.slice(startIdx, endIdx)
            )}</mark>`
          );
          cursor = endIdx;
        }
      }
      if (cursor < line.length) {
        parts.push(escapeHtml(line.slice(cursor)));
      }
      return `<div class="line">${parts.join('')}</div>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)} — Rhymer’s Notepad</title>
<style>
  body { margin: 0; padding: 40px 24px; background: #0f1218; color: #e2e8f0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  main { max-width: 780px; margin: 0 auto; }
  h1 { font-family: system-ui, sans-serif; font-size: 24px; margin: 0 0 24px; color: #f8fafc; }
  .line { line-height: 1.9; white-space: pre-wrap; font-size: 15px; }
  .section { color: #94a3b8; font-weight: 600; margin-top: 12px; }
  .blank { height: 14px; }
  mark.hl { color: #f8fafc; border-radius: 5px; padding: 1px 4px; }
</style>
</head>
<body>
<main>
  <h1>${escapeHtml(title)}</h1>
  ${renderedLines}
</main>
</body>
</html>`;
}
