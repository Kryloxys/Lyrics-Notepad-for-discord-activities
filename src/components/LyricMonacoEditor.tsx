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
import { placeUseWords, readUseWords } from '../freestyle/useWords';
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
  /** Writes the `#use-words` list, over the one that is there. */
  setUseWords: (words: string[]) => void;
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
  const useWordsDecorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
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
    setUseWords(words: string[]) {
      const editor = editorRef.current;
      const model = editor?.getModel();
      if (!editor || !model) return;
      const { lineNumber, endColumn, text } = placeUseWords(model.getValue(), words);
      const range = new monaco.Range(lineNumber, 1, lineNumber, endColumn);
      // Writing the same list again would only add an undo step that does nothing
      if (model.getValueInRange(range) !== text) {
        editor.pushUndoStop();
        editor.executeEdits('cadence-use-words', [{ range, text, forceMoveMarkers: true }]);
        editor.pushUndoStop();
      }
      // The list may be scrolled out of view. Typing scrolls back to the cursor.
      editor.revealLineInCenterIfOutsideViewport(lineNumber, monaco.editor.ScrollType.Smooth);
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

  /** Red for the listed words still to use, crossed out for the used ones. */
  const paintUseWords = (model: monaco.editor.ITextModel) => {
    useWordsDecorationsRef.current?.set(
      readUseWords(model.getValue()).map((word) => ({
        range: new monaco.Range(
          word.lineNumber,
          word.startColumn,
          word.lineNumber,
          word.endColumn
        ),
        options: {
          inlineClassName: word.used ? 'use-word-used' : 'use-word-unused',
          stickiness:
            monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      }))
    );
  };

  const handleMount: OnMount = (editor, monacoInstance) => {
    ensureCadenceThemes(monacoInstance);
    monacoInstance.editor.setTheme(theme === 'dark' ? 'cadence-dark' : 'cadence-light');
    editorRef.current = editor;
    setIsMounted(true);
    decorationsRef.current = editor.createDecorationsCollection([]);
    useWordsDecorationsRef.current = editor.createDecorationsCollection([]);

    const model = editor.getModel();
    if (model) {
      paintUseWords(model);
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

      paintUseWords(currentModel);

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

  useEffect(() => {
    return () => {
      hoverDisposableRef.current?.dispose();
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

    // 2. Section header styling + optional line-end syllable counters
    for (const lineInfo of currentAnalysis.lines) {
      if (lineInfo.lineNumber > lineCount) continue;
      const maxCol = model.getLineMaxColumn(lineInfo.lineNumber);
      const trimmed = lineInfo.text.trim();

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
      } else if (showMargins && lineInfo.wordCount > 0) {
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
              content: `    ${lineInfo.syllables} syl`,
              inlineClassName: 'cadence-line-syllables',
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
          quickSuggestions: false,
          suggestOnTriggerCharacters: false,
          wordBasedSuggestions: 'off',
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
