import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import {
  isHashLine,
  placePrompt,
  readBarCount,
  readHashMarks,
  readSyllableRange,
  syllableVerdict,
  type HashMark,
} from '../freestyle/hashLines';
import { HASH_MENU_OPTIONS, registerHashMenu } from '../freestyle/hashMenu';
import type { TargetHighlightInput } from '../phonetics/overrides';
import type { SharedSession } from '../shared/useSharedPad';
import type {
  HighlightSpan,
  LyricAnalysisResult,
  ManualHighlight,
  WordToken,
} from '../phonetics/types';

// Configure Monaco to run 100% locally via Vite worker without CDN requests
if (typeof self !== 'undefined') {
  self.MonacoEnvironment = {
    getWorker() {
      return new editorWorker();
    },
  };
}
loader.config({ monaco });

export interface LyricMonacoHandle {
  revealRange: (lineNumber: number, startColumn: number, endColumn: number) => void;
  insertWord: (word: string) => void;
  /** Writes the `#topic` and `#use-words` lines, over the ones that are there. */
  putPromptInPad: (topic: string, words: string[]) => void;
  focus: () => void;
}

interface LyricMonacoEditorProps {
  value: string;
  externalVersion: number;
  /** When set, the editor shows and edits this shared text instead of `value`. */
  shared?: SharedSession | null;
  onChange: (nextValue: string) => void;
  theme: 'dark' | 'light';
  analysis: LyricAnalysisResult | null;
  manualHighlights: ManualHighlight[];
  suppressedHighlights: HighlightSpan[];
  focusedGroupId: string | null;
  showSyllableMargins: boolean;
  /** Editor font size in px. */
  fontSize?: number;
  onActiveTokenChange: (token: WordToken | null) => void;
  onSelectionTargetsChange: (targets: TargetHighlightInput[]) => void;
  onCursorInfoChange: (lineNumber: number, hasExplicitSelection: boolean) => void;
  onSyncOverrides: (
    nextManual: ManualHighlight[],
    nextSuppressed: HighlightSpan[]
  ) => void;
  onRequestRemoveSelection: () => void;
  onClearAllHighlights: () => void;
}

const HASH_MARK_CLASSES: Record<HashMark['kind'], string> = {
  todo: 'hash-todo',
  done: 'hash-done',
  avoid: 'hash-avoid',
  topic: 'hash-topic',
  note: 'hash-note',
};

let themesRegistered = false;
function ensureCadenceThemes(m: typeof monaco) {
  if (themesRegistered) return;
  themesRegistered = true;

  m.editor.defineTheme('cadence-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [{ token: '', foreground: 'E2E8F0' }],
    colors: {
      'editor.background': '#0F1218',
      'editor.foreground': '#E2E8F0',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#94A3B8',
      'editor.lineHighlightBackground': '#171C26',
      'editor.lineHighlightBorder': '#1E2430',
      'editorCursor.foreground': '#F59E0B',
      'editor.selectionBackground': '#F59E0B33',
      'editor.inactiveSelectionBackground': '#F59E0B1A',
      'editorGutter.background': '#0F1218',
      'editorSuggestWidget.background': '#171C26',
      'editorSuggestWidget.border': '#334155',
      'editorSuggestWidget.foreground': '#CBD5E1',
      'editorSuggestWidget.selectedBackground': '#2A3345',
      'editorSuggestWidget.selectedForeground': '#F8FAFC',
      'editorSuggestWidget.highlightForeground': '#FBBF24',
      'editorSuggestWidget.focusHighlightForeground': '#FBBF24',
    },
  });

  m.editor.defineTheme('cadence-light', {
    base: 'vs',
    inherit: true,
    rules: [{ token: '', foreground: '0F172A' }],
    colors: {
      'editor.background': '#FFFFFF',
      'editor.foreground': '#0F172A',
      'editorLineNumber.foreground': '#94A3B8',
      'editorLineNumber.activeForeground': '#334155',
      'editor.lineHighlightBackground': '#F8FAFC',
      'editor.lineHighlightBorder': '#E2E8F0',
      'editorCursor.foreground': '#D97706',
      'editor.selectionBackground': '#F59E0B33',
      'editor.inactiveSelectionBackground': '#F59E0B1A',
      'editorGutter.background': '#FFFFFF',
      'editorSuggestWidget.background': '#FFFFFF',
      'editorSuggestWidget.border': '#CBD5E1',
      'editorSuggestWidget.foreground': '#334155',
      'editorSuggestWidget.selectedBackground': '#FEF3C7',
      'editorSuggestWidget.selectedForeground': '#0F172A',
      'editorSuggestWidget.highlightForeground': '#B45309',
      'editorSuggestWidget.focusHighlightForeground': '#B45309',
    },
  });
}

export const LyricMonacoEditor = forwardRef<
  LyricMonacoHandle,
  LyricMonacoEditorProps
>(function LyricMonacoEditor(
  {
    value,
    externalVersion,
    shared = null,
    onChange,
    theme,
    analysis,
    manualHighlights,
    suppressedHighlights,
    focusedGroupId,
    showSyllableMargins,
    fontSize = 15,
    onActiveTokenChange,
    onSelectionTargetsChange,
    onCursorInfoChange,
    onSyncOverrides,
    onRequestRemoveSelection,
    onClearAllHighlights,
  },
  ref
) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const decorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const hashDecorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const trackerIdsRef = useRef<string[]>([]);
  const trackerMetaRef = useRef<
    Array<{
      kind: 'manual' | 'suppressed';
      id: string;
      colorIndex?: number;
    }>
  >([]);
  const isInternalShiftRef = useRef(false);
  const isLoadingValueRef = useRef(false);
  const [isMounted, setIsMounted] = useState(false);

  const analysisRef = useRef<LyricAnalysisResult | null>(analysis);
  const manualHighlightsRef = useRef<ManualHighlight[]>(manualHighlights);
  const suppressedHighlightsRef = useRef<HighlightSpan[]>(suppressedHighlights);
  const onActiveTokenChangeRef = useRef(onActiveTokenChange);
  const onSelectionTargetsChangeRef = useRef(onSelectionTargetsChange);
  const onCursorInfoChangeRef = useRef(onCursorInfoChange);
  const onSyncOverridesRef = useRef(onSyncOverrides);
  const onRequestRemoveSelectionRef = useRef(onRequestRemoveSelection);
  const onClearAllHighlightsRef = useRef(onClearAllHighlights);
  const hoverDisposableRef = useRef<monaco.IDisposable | null>(null);
  const hashMenuDisposableRef = useRef<monaco.IDisposable | null>(null);
  const actionDisposableRef = useRef<monaco.IDisposable | null>(null);
  const clearAllDisposableRef = useRef<monaco.IDisposable | null>(null);
  const latestValueRef = useRef<string>(value);
  latestValueRef.current = value;

  analysisRef.current = analysis;
  manualHighlightsRef.current = manualHighlights;
  suppressedHighlightsRef.current = suppressedHighlights;
  onActiveTokenChangeRef.current = onActiveTokenChange;
  onSelectionTargetsChangeRef.current = onSelectionTargetsChange;
  onCursorInfoChangeRef.current = onCursorInfoChange;
  onSyncOverridesRef.current = onSyncOverrides;
  onRequestRemoveSelectionRef.current = onRequestRemoveSelection;
  onClearAllHighlightsRef.current = onClearAllHighlights;

  useImperativeHandle(ref, () => ({
    revealRange(lineNumber: number, startColumn: number, endColumn: number) {
      const editor = editorRef.current;
      if (!editor) return;
      const range = new monaco.Range(lineNumber, startColumn, lineNumber, endColumn);
      editor.setSelection(range);
      editor.revealRangeInCenterIfOutsideViewport(range, monaco.editor.ScrollType.Smooth);
      editor.focus();
    },
    insertWord(word: string) {
      const editor = editorRef.current;
      if (!editor) return;
      const selection = editor.getSelection();
      const model = editor.getModel();
      if (!selection || !model) return;

      const lineContent = model.getLineContent(selection.startLineNumber);
      const charBefore =
        selection.startColumn > 1
          ? lineContent[selection.startColumn - 2]
          : '';
      const needsLeadingSpace =
        selection.isEmpty() && charBefore !== '' && !/\s/.test(charBefore);
      const textToInsert = needsLeadingSpace ? ` ${word}` : word;

      editor.executeEdits('cadence-insert-rhyme', [
        {
          range: selection,
          text: textToInsert,
          forceMoveMarkers: true,
        },
      ]);
      editor.focus();
    },
    putPromptInPad(topic: string, words: string[]) {
      const editor = editorRef.current;
      const model = editor?.getModel();
      if (!editor || !model) return;
      // Writing the same lines again would only add an undo step that does nothing
      const edits = placePrompt(model.getValue(), topic, words);
      if (edits.length > 0) {
        editor.pushUndoStop();
        editor.executeEdits(
          'cadence-put-prompt',
          edits.map(({ lineNumber, startColumn, endColumn, text }) => ({
            range: new monaco.Range(lineNumber, startColumn, lineNumber, endColumn),
            text,
            forceMoveMarkers: true,
          }))
        );
        editor.pushUndoStop();
      }
      // They may be scrolled out of view. Typing scrolls back to the cursor.
      editor.revealLineInCenterIfOutsideViewport(
        model.getLinesContent().findIndex(isHashLine) + 1,
        monaco.editor.ScrollType.Smooth
      );
      editor.focus();
    },
    focus() {
      editorRef.current?.focus();
    },
  }));

  const findTokenAtPosition = (position: monaco.IPosition | null): WordToken | null => {
    const current = analysisRef.current;
    if (!position || !current) return null;
    return (
      current.tokens.find(
        (t) =>
          t.lineNumber === position.lineNumber &&
          position.column >= t.startColumn &&
          position.column <= t.endColumn
      ) ?? null
    );
  };

  const syncSelectionState = (
    editor: monaco.editor.IStandaloneCodeEditor,
    selection: monaco.Selection | null
  ) => {
    const model = editor.getModel();
    const pos = selection?.getPosition() ?? editor.getPosition();
    const activeTok = findTokenAtPosition(pos);
    onActiveTokenChangeRef.current(activeTok);

    if (pos) {
      onCursorInfoChangeRef.current(pos.lineNumber, Boolean(selection && !selection.isEmpty()));
    }

    if (!model || !selection) {
      onSelectionTargetsChangeRef.current([]);
      return;
    }

    if (!selection.isEmpty()) {
      const spans: TargetHighlightInput[] = [];
      for (
        let line = selection.startLineNumber;
        line <= selection.endLineNumber;
        line++
      ) {
        const lineLen = model.getLineMaxColumn(line);
        const rawStart = line === selection.startLineNumber ? selection.startColumn : 1;
        const rawEnd = line === selection.endLineNumber ? selection.endColumn : lineLen;
        if (rawEnd <= rawStart) continue;

        const slice = model.getValueInRange(
          new monaco.Range(line, rawStart, line, rawEnd)
        );
        const leadSpaces = slice.length - slice.trimStart().length;
        const trailSpaces = slice.length - slice.trimEnd().length;
        const startCol = rawStart + leadSpaces;
        const endCol = rawEnd - trailSpaces;
        if (endCol <= startCol) continue;

        const trimmed = slice.trim();
        spans.push({
          lineNumber: line,
          startColumn: startCol,
          endColumn: endCol,
          text: trimmed,
        });
      }
      onSelectionTargetsChangeRef.current(spans);
      return;
    }

    if (activeTok) {
      onSelectionTargetsChangeRef.current([
        {
          lineNumber: activeTok.lineNumber,
          startColumn: activeTok.startColumn,
          endColumn: activeTok.endColumn,
          text: activeTok.word,
        },
      ]);
      return;
    }

    if (pos) {
      const wordInfo = model.getWordAtPosition(pos);
      if (wordInfo) {
        onSelectionTargetsChangeRef.current([
          {
            lineNumber: pos.lineNumber,
            startColumn: wordInfo.startColumn,
            endColumn: wordInfo.endColumn,
            text: wordInfo.word,
          },
        ]);
        return;
      }
    }

    onSelectionTargetsChangeRef.current([]);
  };

  const syncTrackerDecorations = (
    model: monaco.editor.ITextModel,
    manual: ManualHighlight[],
    suppressed: HighlightSpan[]
  ) => {
    const nextMeta: Array<{
      kind: 'manual' | 'suppressed';
      id: string;
      colorIndex?: number;
    }> = [];
    const decs: monaco.editor.IModelDeltaDecoration[] = [];

    for (const m of manual) {
      nextMeta.push({ kind: 'manual', id: m.id, colorIndex: m.colorIndex });
      decs.push({
        range: new monaco.Range(m.lineNumber, m.startColumn, m.lineNumber, m.endColumn),
        options: {
          stickiness:
            monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      });
    }

    for (const s of suppressed) {
      nextMeta.push({ kind: 'suppressed', id: s.id });
      decs.push({
        range: new monaco.Range(s.lineNumber, s.startColumn, s.lineNumber, s.endColumn),
        options: {
          stickiness:
            monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      });
    }

    trackerMetaRef.current = nextMeta;
    trackerIdsRef.current = model.deltaDecorations(trackerIdsRef.current, decs);
  };

  /** Marks the # lines and what they are about. Syllable ranges are in `applyDecorations`. */
  const paintHashLines = (model: monaco.editor.ITextModel) => {
    const text = model.getValue();
    const stickiness = monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges;
    const decorations: monaco.editor.IModelDeltaDecoration[] = readHashMarks(
      text,
      analysisRef.current?.rhymeWith
    ).map((mark) => ({
      range: new monaco.Range(mark.lineNumber, mark.startColumn, mark.lineNumber, mark.endColumn),
      options: { inlineClassName: HASH_MARK_CLASSES[mark.kind], stickiness },
    }));

    const bars = readBarCount(text);
    if (bars) {
      const column = model.getLineMaxColumn(bars.lineNumber);
      decorations.push({
        range: new monaco.Range(bars.lineNumber, column, bars.lineNumber, column),
        options: {
          showIfCollapsed: true,
          after: {
            content: `  ${bars.count} / ${bars.target}`,
            inlineClassName: bars.count >= bars.target ? 'hash-bars hash-bars-done' : 'hash-bars',
            inlineClassNameAffectsLetterSpacing: true,
            cursorStops: monaco.editor.InjectedTextCursorStops.None,
          },
          stickiness,
        },
      });
    }
    hashDecorationsRef.current?.set(decorations);
  };

  const handleMount: OnMount = (editor, monacoInstance) => {
    ensureCadenceThemes(monacoInstance);
    monacoInstance.editor.setTheme(theme === 'dark' ? 'cadence-dark' : 'cadence-light');
    editorRef.current = editor;
    setIsMounted(true);
    decorationsRef.current = editor.createDecorationsCollection([]);
    hashDecorationsRef.current = editor.createDecorationsCollection([]);

    const model = editor.getModel();
    if (model) {
      paintHashLines(model);
      syncTrackerDecorations(
        model,
        manualHighlightsRef.current,
        suppressedHighlightsRef.current
      );
    }

    // Keep the line being written in view when the on-screen keyboard opens
    let editorHeight = editor.getLayoutInfo().height;
    editor.onDidLayoutChange(({ height }) => {
      const changed = height !== editorHeight;
      editorHeight = height;
      const position = editor.getPosition();
      if (changed && position && editor.hasTextFocus()) {
        editor.revealPositionInCenterIfOutsideViewport(position);
      }
    });

    editor.onDidChangeCursorSelection((e) => {
      syncSelectionState(editor, e.selection);
    });

    editor.onDidChangeModelContent(() => {
      const currentModel = editor.getModel();
      if (!currentModel) return;

      paintHashLines(currentModel);

      if (trackerIdsRef.current.length > 0) {
        const nextManual: ManualHighlight[] = [];
        const nextSuppressed: HighlightSpan[] = [];

        trackerIdsRef.current.forEach((decId, idx) => {
          const meta = trackerMetaRef.current[idx];
          if (!meta) return;
          const r = currentModel.getDecorationRange(decId);
          if (
            !r ||
            r.startLineNumber !== r.endLineNumber ||
            r.endColumn <= r.startColumn
          ) {
            return;
          }
          const spanText = currentModel.getValueInRange(r);
          if (!spanText.trim()) return;

          if (meta.kind === 'manual') {
            nextManual.push({
              id: meta.id,
              lineNumber: r.startLineNumber,
              startColumn: r.startColumn,
              endColumn: r.endColumn,
              text: spanText,
              colorIndex: meta.colorIndex ?? 0,
            });
          } else {
            nextSuppressed.push({
              id: meta.id,
              lineNumber: r.startLineNumber,
              startColumn: r.startColumn,
              endColumn: r.endColumn,
              text: spanText,
            });
          }
        });

        const prevManual = manualHighlightsRef.current;
        const prevSuppressed = suppressedHighlightsRef.current;
        const changed =
          nextManual.length !== prevManual.length ||
          nextSuppressed.length !== prevSuppressed.length ||
          nextManual.some(
            (m, i) =>
              m.lineNumber !== prevManual[i]?.lineNumber ||
              m.startColumn !== prevManual[i]?.startColumn ||
              m.endColumn !== prevManual[i]?.endColumn ||
              m.text !== prevManual[i]?.text
          ) ||
          nextSuppressed.some(
            (s, i) =>
              s.lineNumber !== prevSuppressed[i]?.lineNumber ||
              s.startColumn !== prevSuppressed[i]?.startColumn ||
              s.endColumn !== prevSuppressed[i]?.endColumn ||
              s.text !== prevSuppressed[i]?.text
          );

        if (changed) {
          isInternalShiftRef.current = true;
          onSyncOverridesRef.current(nextManual, nextSuppressed);
        }
      }

      syncSelectionState(editor, editor.getSelection());
    });

    actionDisposableRef.current?.dispose();
    actionDisposableRef.current = editor.addAction({
      id: 'cadence-remove-highlight',
      label: 'Remove Highlight',
      contextMenuGroupId: 'navigation',
      contextMenuOrder: 1.5,
      run: () => {
        onRequestRemoveSelectionRef.current();
      },
    });

    clearAllDisposableRef.current?.dispose();
    clearAllDisposableRef.current = editor.addAction({
      id: 'cadence-clear-all-highlights',
      label: 'Clear All Highlights',
      contextMenuGroupId: 'navigation',
      contextMenuOrder: 1.6,
      run: () => {
        onClearAllHighlightsRef.current();
      },
    });

    hoverDisposableRef.current?.dispose();
    hoverDisposableRef.current = monacoInstance.languages.registerHoverProvider(
      'plaintext',
      {
        provideHover(model: monaco.editor.ITextModel, position: monaco.Position) {
          const current = analysisRef.current;
          if (!current || model !== editor.getModel()) return null;

          const tok = current.tokens.find(
            (t) =>
              t.lineNumber === position.lineNumber &&
              position.column >= t.startColumn &&
              position.column <= t.endColumn
          );
          if (!tok) return null;

          const group = tok.rhymeGroupId
            ? current.rhymeGroups.find((g) => g.id === tok.rhymeGroupId)
            : null;

          const partners = group
            ? group.uniqueWords.filter((w) => w !== tok.normalized).slice(0, 8)
            : [];

          const contents: monaco.IMarkdownString[] = [
            {
              value: `**${tok.word}** · \`/${tok.entry.phonemes.join(' ')}/\``,
            },
            {
              value: `${tok.entry.syllables} ${
                tok.entry.syllables === 1 ? 'syllable' : 'syllables'
              } · Stress: \`${tok.entry.stressPattern}\` · Tail: \`${
                tok.entry.rhymeTail
              }\` (${tok.entry.source === 'cmu' ? 'CMU Dict' : 'Estimated'})`,
            },
          ];

          if (partners.length > 0) {
            contents.push({
              value: `Rhymes in lyrics: ${partners.map((p) => `**${p}**`).join(', ')}`,
            });
          }

          return {
            range: new monacoInstance.Range(
              tok.lineNumber,
              tok.startColumn,
              tok.lineNumber,
              tok.endColumn
            ),
            contents,
          };
        },
      }
    );

    hashMenuDisposableRef.current?.dispose();
    hashMenuDisposableRef.current = registerHashMenu(editor);

    applyDecorations(editor, analysisRef.current, focusedGroupId, showSyllableMargins);
    syncSelectionState(editor, editor.getSelection());
  };

  // Sync external lyric changes (e.g. preset switches) only when externalVersion
  // increments, so rapid user keystrokes never trigger editor.setValue().
  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;
    const target = latestValueRef.current;
    if (editor.getValue() !== target) {
      trackerMetaRef.current = [];
      trackerIdsRef.current = model.deltaDecorations(trackerIdsRef.current, []);
      isLoadingValueRef.current = true;
      editor.setValue(target);
      isLoadingValueRef.current = false;
      syncSelectionState(editor, editor.getSelection());
    }
  }, [externalVersion]);

  // Must come after the effect above: on leaving, the shared text has to be
  // disconnected before the private lyrics are put back.
  useEffect(() => {
    const editor = editorRef.current;
    if (!shared || !isMounted || !editor) return;
    return shared.bindEditor(editor);
  }, [shared, isMounted]);

  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;
    if (isInternalShiftRef.current) {
      isInternalShiftRef.current = false;
      return;
    }
    syncTrackerDecorations(model, manualHighlights, suppressedHighlights);
  }, [manualHighlights, suppressedHighlights]);

  useEffect(() => {
    monaco.editor.setTheme(theme === 'dark' ? 'cadence-dark' : 'cadence-light');
  }, [theme]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    applyDecorations(editor, analysis, focusedGroupId, showSyllableMargins);
    syncSelectionState(editor, editor.getSelection());
  }, [analysis, focusedGroupId, showSyllableMargins]);

  // The analysis says which #rhyme-with words have their rhyme
  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (model) paintHashLines(model);
  }, [analysis?.rhymeWith]);

  useEffect(() => {
    return () => {
      hoverDisposableRef.current?.dispose();
      hashMenuDisposableRef.current?.dispose();
      actionDisposableRef.current?.dispose();
      clearAllDisposableRef.current?.dispose();
    };
  }, []);

  function applyDecorations(
    editor: monaco.editor.IStandaloneCodeEditor,
    currentAnalysis: LyricAnalysisResult | null,
    activeFocusGroupId: string | null,
    showMargins: boolean
  ) {
    const collection = decorationsRef.current;
    const model = editor.getModel();
    if (!collection || !model) return;

    if (!currentAnalysis) {
      collection.set([]);
      return;
    }

    const lineCount = model.getLineCount();
    const decorations: monaco.editor.IModelDeltaDecoration[] = [];

    // 1. Word & multi-word mosaic rhyme highlight decorations
    for (const group of currentAnalysis.rhymeGroups) {
      const isFocused =
        activeFocusGroupId !== null && group.id === activeFocusGroupId;
      const isDimmed =
        activeFocusGroupId !== null && group.id !== activeFocusGroupId;

      const classes = [
        'rhyme-dec-base',
        `rhyme-dec-c${group.colorIndex}`,
        isFocused ? 'rhyme-dec-focused' : '',
        isDimmed ? 'rhyme-dec-dimmed' : '',
      ]
        .filter(Boolean)
        .join(' ');

      for (const token of group.tokens) {
        if (token.lineNumber > lineCount) continue;
        decorations.push({
          range: new monaco.Range(
            token.lineNumber,
            token.startColumn,
            token.lineNumber,
            token.endColumn
          ),
          options: {
            inlineClassName: classes,
            stickiness:
              monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          },
        });
      }
    }

    // 2. Section header styling + optional line-end syllable counters, which also say
    // what is outside the #syllables range
    const syllableRange = readSyllableRange(currentAnalysis.lines.map((line) => line.text));
    for (const lineInfo of currentAnalysis.lines) {
      if (lineInfo.lineNumber > lineCount) continue;
      const maxCol = model.getLineMaxColumn(lineInfo.lineNumber);
      const trimmed = lineInfo.text.trim();
      // The analysis can be of a slightly older text. Do not blame the wrong line.
      const verdict =
        syllableRange && lineInfo.text === model.getLineContent(lineInfo.lineNumber)
          ? syllableVerdict(syllableRange, lineInfo.syllables)
          : null;

      if (/^\[[^\]]+\]$/.test(trimmed)) {
        decorations.push({
          range: new monaco.Range(
            lineInfo.lineNumber,
            1,
            lineInfo.lineNumber,
            maxCol
          ),
          options: {
            inlineClassName: 'cadence-section-header',
            stickiness:
              monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          },
        });
      } else if ((showMargins || verdict) && lineInfo.wordCount > 0) {
        if (verdict) {
          decorations.push({
            // The whole line, so that every row of a wrapped line gets the edge
            range: new monaco.Range(lineInfo.lineNumber, 1, lineInfo.lineNumber, maxCol),
            options: {
              linesDecorationsClassName: 'hash-off-range-edge',
              stickiness:
                monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
            },
          });
        }
        decorations.push({
          range: new monaco.Range(
            lineInfo.lineNumber,
            maxCol,
            lineInfo.lineNumber,
            maxCol
          ),
          options: {
            showIfCollapsed: true,
            after: {
              // Spaced with text, not CSS padding, which would push the cursor away
              content: `    ${lineInfo.syllables} syl${verdict ? `, ${verdict}` : ''}`,
              inlineClassName: verdict
                ? 'cadence-line-syllables hash-off-range'
                : 'cadence-line-syllables',
              inlineClassNameAffectsLetterSpacing: true,
              cursorStops: monaco.editor.InjectedTextCursorStops.None,
            },
            stickiness:
              monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          },
        });
      }
    }

    collection.set(decorations);
  }

  return (
    <div
      className="relative flex-1 w-full min-h-[160px] lg:min-h-[460px] h-full overflow-hidden"
      data-testid="monaco-lyric-editor"
    >
      <Editor
        height="100%"
        defaultLanguage="plaintext"
        defaultValue={value}
        theme={theme === 'dark' ? 'cadence-dark' : 'cadence-light'}
        onChange={(val) => {
          // Not an edit. Reporting it could undo a newer version that is on its way.
          if (!isLoadingValueRef.current) onChange(val ?? '');
        }}
        onMount={handleMount}
        options={{
          fontFamily: '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, monospace',
          fontSize,
          lineHeight: Math.round(fontSize * 1.87),
          padding: { top: 20, bottom: 24 },
          wordWrap: 'on',
          wrappingStrategy: 'advanced',
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          renderLineHighlight: 'line',
          lineNumbersMinChars: 3,
          glyphMargin: false,
          folding: false,
          overviewRulerBorder: false,
          hideCursorInOverviewRuler: true,
          ...HASH_MENU_OPTIONS,
          parameterHints: { enabled: false },
          tabSize: 2,
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
          automaticLayout: true,
          ariaLabel: 'Lyric editor with asynchronous rhyme highlighting',
        }}
      />
    </div>
  );
});
