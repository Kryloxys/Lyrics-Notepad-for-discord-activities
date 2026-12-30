import { isUseWordsLine } from '../freestyle/useWords';
import { getRhymeColor } from './palette';
import type {
  HighlightSpan,
  LyricAnalysisResult,
  ManualHighlight,
  RhymeGroup,
} from './types';

export interface SpanBounds {
  lineNumber: number;
  startColumn: number;
  endColumn: number;
}

export interface TargetHighlightInput extends SpanBounds {
  text: string;
}

let nextOverrideSeq = 1;
function makeOverrideId(prefix: 'man' | 'sup'): string {
  nextOverrideSeq += 1;
  return `${prefix}-${nextOverrideSeq}-${Date.now().toString(36)}`;
}

export function spansOverlap(a: SpanBounds, b: SpanBounds): boolean {
  return (
    a.lineNumber === b.lineNumber &&
    a.startColumn < b.endColumn &&
    b.startColumn < a.endColumn
  );
}

export function addManualHighlightSpans(
  existingManual: ManualHighlight[],
  existingSuppressed: HighlightSpan[],
  spans: TargetHighlightInput[],
  colorIndex: number
): {
  manualHighlights: ManualHighlight[];
  suppressedHighlights: HighlightSpan[];
} {
  const validSpans = spans.filter(
    (s) => s.endColumn > s.startColumn && s.text.trim().length > 0
  );
  if (validSpans.length === 0) {
    return {
      manualHighlights: existingManual,
      suppressedHighlights: existingSuppressed,
    };
  }

  const remainingManual = existingManual.filter(
    (m) => !validSpans.some((s) => spansOverlap(m, s))
  );
  const remainingSuppressed = existingSuppressed.filter(
    (sup) => !validSpans.some((s) => spansOverlap(sup, s))
  );

  const additions: ManualHighlight[] = validSpans.map((s) => ({
    id: makeOverrideId('man'),
    lineNumber: s.lineNumber,
    startColumn: s.startColumn,
    endColumn: s.endColumn,
    text: s.text,
    colorIndex,
  }));

  const mergedManual = [...remainingManual, ...additions].sort(
    (a, b) => a.lineNumber - b.lineNumber || a.startColumn - b.startColumn
  );

  return {
    manualHighlights: mergedManual,
    suppressedHighlights: remainingSuppressed,
  };
}

export function removeHighlightsAtSpans(
  existingManual: ManualHighlight[],
  existingSuppressed: HighlightSpan[],
  baseGroups: RhymeGroup[],
  targetSpans: TargetHighlightInput[]
): {
  manualHighlights: ManualHighlight[];
  suppressedHighlights: HighlightSpan[];
} {
  const validTargets = targetSpans.filter((s) => s.endColumn > s.startColumn);
  if (validTargets.length === 0) {
    return {
      manualHighlights: existingManual,
      suppressedHighlights: existingSuppressed,
    };
  }

  const nextManual = existingManual.filter(
    (m) => !validTargets.some((t) => spansOverlap(m, t))
  );

  const nextSuppressed = [...existingSuppressed];
  for (const group of baseGroups) {
    for (const tok of group.tokens) {
      if (!validTargets.some((t) => spansOverlap(tok, t))) continue;
      const alreadySuppressed = nextSuppressed.some(
        (sup) =>
          sup.lineNumber === tok.lineNumber &&
          sup.startColumn === tok.startColumn &&
          sup.endColumn === tok.endColumn
      );
      if (!alreadySuppressed) {
        nextSuppressed.push({
          id: makeOverrideId('sup'),
          lineNumber: tok.lineNumber,
          startColumn: tok.startColumn,
          endColumn: tok.endColumn,
          text: tok.word,
        });
      }
    }
  }

  return {
    manualHighlights: nextManual,
    suppressedHighlights: nextSuppressed,
  };
}

export function suppressGroupHighlights(
  existingManual: ManualHighlight[],
  existingSuppressed: HighlightSpan[],
  group: RhymeGroup
): {
  manualHighlights: ManualHighlight[];
  suppressedHighlights: HighlightSpan[];
} {
  if (group.isCustom) {
    const nextManual = existingManual.filter(
      (m) =>
        !(
          m.colorIndex === group.colorIndex &&
          group.tokens.some((tok) => spansOverlap(m, tok))
        )
    );
    return {
      manualHighlights: nextManual,
      suppressedHighlights: existingSuppressed,
    };
  }

  const nextSuppressed = [...existingSuppressed];
  for (const tok of group.tokens) {
    const alreadySuppressed = nextSuppressed.some(
      (sup) =>
        sup.lineNumber === tok.lineNumber &&
        sup.startColumn === tok.startColumn &&
        sup.endColumn === tok.endColumn
    );
    if (!alreadySuppressed) {
      nextSuppressed.push({
        id: makeOverrideId('sup'),
        lineNumber: tok.lineNumber,
        startColumn: tok.startColumn,
        endColumn: tok.endColumn,
        text: tok.word,
      });
    }
  }

  return {
    manualHighlights: existingManual,
    suppressedHighlights: nextSuppressed,
  };
}

export function applyHighlightOverrides(
  baseAnalysis: LyricAnalysisResult | null,
  manualHighlights: ManualHighlight[],
  suppressedHighlights: HighlightSpan[],
  autoHighlightsEnabled = true
): LyricAnalysisResult | null {
  if (!baseAnalysis) return null;
  if (
    autoHighlightsEnabled &&
    manualHighlights.length === 0 &&
    suppressedHighlights.length === 0
  ) {
    return baseAnalysis;
  }

  // 1. Filter out suppressed or manually overridden automatic tokens (if auto enabled)
  const adjustedAutoGroups: RhymeGroup[] = [];
  if (autoHighlightsEnabled) {
    for (const group of baseAnalysis.rhymeGroups) {
      const remainingTokens = group.tokens.filter(
        (tok) =>
          !suppressedHighlights.some((sup) => spansOverlap(tok, sup)) &&
          !manualHighlights.some((man) => spansOverlap(tok, man))
      );
      if (remainingTokens.length === 0) continue;

      adjustedAutoGroups.push({
        ...group,
        occurrences: remainingTokens.length,
        uniqueWords: Array.from(
          new Set(remainingTokens.map((t) => t.word.toLowerCase()))
        ),
        tokens: remainingTokens,
      });
    }
  }

  // 2. Group user-added manual highlights by colorIndex
  const manualByColor = new Map<number, ManualHighlight[]>();
  for (const man of manualHighlights) {
    const bucket = manualByColor.get(man.colorIndex) ?? [];
    bucket.push(man);
    manualByColor.set(man.colorIndex, bucket);
  }

  const customGroups: RhymeGroup[] = Array.from(manualByColor.entries()).map(
    ([colorIndex, items]) => {
      const sorted = [...items].sort(
        (a, b) => a.lineNumber - b.lineNumber || a.startColumn - b.startColumn
      );
      const color = getRhymeColor(colorIndex);
      return {
        id: `custom-c${colorIndex}`,
        rhymeKey: `manual-c${colorIndex}`,
        displayTail: `Manual · ${color.name}`,
        colorIndex,
        syllables: 1,
        occurrences: sorted.length,
        uniqueWords: Array.from(
          new Set(sorted.map((s) => s.text.trim().toLowerCase()))
        ),
        isCustom: true,
        tokens: sorted.map((s) => ({
          id: s.id,
          word: s.text,
          lineNumber: s.lineNumber,
          startColumn: s.startColumn,
          endColumn: s.endColumn,
          isLineEnd: false,
        })),
      };
    }
  );

  const mergedGroups = [...adjustedAutoGroups, ...customGroups].sort(
    (a, b) =>
      a.tokens[0].lineNumber - b.tokens[0].lineNumber ||
      a.tokens[0].startColumn - b.tokens[0].startColumn
  );

  // 3. Recompute per-token highlight assignment & line-end colors
  const updatedTokens = baseAnalysis.tokens.map((tok) => {
    const manualMatch = manualHighlights.find((m) => spansOverlap(tok, m));
    if (manualMatch) {
      return {
        ...tok,
        rhymeGroupId: `custom-c${manualMatch.colorIndex}`,
        colorIndex: manualMatch.colorIndex,
      };
    }

    if (!autoHighlightsEnabled) {
      return {
        ...tok,
        rhymeGroupId: null,
        colorIndex: null,
      };
    }

    const suppressedMatch = suppressedHighlights.some((sup) =>
      spansOverlap(tok, sup)
    );
    if (suppressedMatch) {
      return {
        ...tok,
        rhymeGroupId: null,
        colorIndex: null,
      };
    }

    return tok;
  });

  const tokensByLine = new Map<number, typeof updatedTokens>();
  for (const tok of updatedTokens) {
    const arr = tokensByLine.get(tok.lineNumber) ?? [];
    arr.push(tok);
    tokensByLine.set(tok.lineNumber, arr);
  }

  const updatedLines = baseAnalysis.lines.map((line) => {
    const lineTokens = tokensByLine.get(line.lineNumber) ?? [];
    const endToken =
      lineTokens.length > 0 ? lineTokens[lineTokens.length - 1] : null;
    return {
      ...line,
      endRhymeGroupId: endToken?.rhymeGroupId ?? null,
      endColorIndex: endToken?.colorIndex ?? null,
    };
  });

  const rhymingWordCount = updatedTokens.filter(
    (t) => t.rhymeGroupId !== null
  ).length;
  const wordCount = baseAnalysis.stats.wordCount;
  const rhymeDensity =
    wordCount > 0 ? Math.round((rhymingWordCount / wordCount) * 100) : 0;

  return {
    ...baseAnalysis,
    tokens: updatedTokens,
    rhymeGroups: mergedGroups,
    lines: updatedLines,
    stats: {
      ...baseAnalysis.stats,
      rhymeGroupCount: mergedGroups.length,
      rhymingWordCount,
      rhymeDensity,
    },
  };
}

export function getTargetHighlightState(
  mergedAnalysis: LyricAnalysisResult | null,
  manualHighlights: ManualHighlight[],
  targetSpans: TargetHighlightInput[]
): { isHighlighted: boolean; activeColorIndex: number | null } {
  const validTargets = targetSpans.filter((s) => s.endColumn > s.startColumn);
  if (validTargets.length === 0) {
    return { isHighlighted: false, activeColorIndex: null };
  }

  const manualHit = manualHighlights.find((m) =>
    validTargets.some((t) => spansOverlap(m, t))
  );
  if (manualHit) {
    return { isHighlighted: true, activeColorIndex: manualHit.colorIndex };
  }

  if (mergedAnalysis) {
    for (const group of mergedAnalysis.rhymeGroups) {
      if (
        group.tokens.some((tok) =>
          validTargets.some((t) => spansOverlap(tok, t))
        )
      ) {
        return { isHighlighted: true, activeColorIndex: group.colorIndex };
      }
    }
  }

  return { isHighlighted: false, activeColorIndex: null };
}

export interface LyricSection {
  id: string;
  label: string;
  startLine: number;
  endLine: number;
  spans: TargetHighlightInput[];
}

function makeTrimmedLineSpan(
  lines: string[],
  lineIdx: number
): TargetHighlightInput | null {
  const line = lines[lineIdx];
  if (line === undefined) return null;
  const trimmed = line.trim();
  if (!trimmed) return null;
  const lead = line.length - line.trimStart().length;
  const trail = line.length - line.trimEnd().length;
  return {
    lineNumber: lineIdx + 1,
    startColumn: 1 + lead,
    endColumn: line.length + 1 - trail,
    text: trimmed,
  };
}

export function getLineTargetSpans(
  text: string,
  lineNumber: number
): TargetHighlightInput[] {
  const lines = text.split(/\r?\n/);
  const span = makeTrimmedLineSpan(lines, lineNumber - 1);
  return span ? [span] : [];
}

export function parseLyricSections(text: string): LyricSection[] {
  const lines = text.split(/\r?\n/);
  const headerRegex = /^\s*\[([^\]]+)\]\s*$/;
  const hasHeaders = lines.some((l) => headerRegex.test(l));
  const sections: LyricSection[] = [];

  if (hasHeaders) {
    let currentLabel = 'Intro';
    let currentStart = 1;
    let bodySpans: TargetHighlightInput[] = [];
    let headerSpan: TargetHighlightInput | null = null;
    let lastLine = 1;

    const flush = () => {
      const spans = bodySpans.length > 0 ? bodySpans : headerSpan ? [headerSpan] : [];
      if (spans.length === 0) return;
      sections.push({
        id: `sec-${sections.length + 1}-${currentStart}`,
        label: currentLabel,
        startLine: currentStart,
        endLine: Math.max(currentStart, lastLine),
        spans,
      });
    };

    for (let i = 0; i < lines.length; i++) {
      const lineNum = i + 1;
      const line = lines[i];
      const match = line.match(headerRegex);
      if (match) {
        flush();
        currentLabel = match[1].trim();
        currentStart = lineNum;
        lastLine = lineNum;
        headerSpan = makeTrimmedLineSpan(lines, i);
        bodySpans = [];
      } else if (!isUseWordsLine(line)) {
        const span = makeTrimmedLineSpan(lines, i);
        if (span) {
          if (bodySpans.length === 0 && !headerSpan) {
            currentStart = lineNum;
          }
          bodySpans.push(span);
          lastLine = lineNum;
        }
      }
    }
    flush();
    return sections;
  }

  // Group contiguous non-empty lines separated by blank lines into stanzas
  let stanzaSpans: TargetHighlightInput[] = [];
  let stanzaStart = 1;
  let stanzaEnd = 1;

  const flushStanza = () => {
    if (stanzaSpans.length === 0) return;
    const idx = sections.length + 1;
    sections.push({
      id: `stanza-${idx}-${stanzaStart}`,
      label: `Stanza ${idx}`,
      startLine: stanzaStart,
      endLine: stanzaEnd,
      spans: stanzaSpans,
    });
    stanzaSpans = [];
  };

  for (let i = 0; i < lines.length; i++) {
    if (isUseWordsLine(lines[i])) continue;
    const lineNum = i + 1;
    const span = makeTrimmedLineSpan(lines, i);
    if (span) {
      if (stanzaSpans.length === 0) {
        stanzaStart = lineNum;
      }
      stanzaSpans.push(span);
      stanzaEnd = lineNum;
    } else {
      flushStanza();
    }
  }
  flushStanza();

  return sections;
}

export function getSectionForLine(
  sections: LyricSection[],
  lineNumber: number
): LyricSection | null {
  if (sections.length === 0) return null;
  const exact = sections.find(
    (s) => lineNumber >= s.startLine && lineNumber <= s.endLine
  );
  if (exact) return exact;

  // Fallback to closest section when cursor is on a blank line between sections
  let best = sections[0];
  let bestDist = Infinity;
  for (const s of sections) {
    const dist =
      lineNumber < s.startLine
        ? s.startLine - lineNumber
        : lineNumber - s.endLine;
    if (dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }
  return best;
}

