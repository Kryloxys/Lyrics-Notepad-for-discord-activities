import * as monaco from 'monaco-editor/editor/editor.api';
import * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { cursorColors } from './people';
import { cleanName } from './room';
import {
  applyLocalChanges,
  caretPastHashLines,
  fromSharedSelection,
  remoteChanges,
  toSharedSelection,
  type SharedSelection,
  type TextChange,
} from './textSync';

/**
 * Connects the lyric editor to a shared text. (The y-monaco package does the same
 * job, but imports a path this version of Monaco no longer exposes.)
 * Returns a function that disconnects them.
 */
export function bindEditor(
  editor: monaco.editor.IStandaloneCodeEditor,
  text: Y.Text,
  awareness: Awareness
): () => void {
  const model = editor.getModel();
  const doc = text.doc;
  if (!model || !doc) return () => {};

  const origin = {};
  const undo = new Y.UndoManager(text, { trackedOrigins: new Set([origin]) });
  let busy = false;
  let selectionBefore: SharedSelection | null = null;

  const exclusively = (run: () => void) => {
    if (busy) return;
    busy = true;
    try {
      run();
    } finally {
      busy = false;
    }
  };

  /** Safety net: if the two ever differ, the shared text wins. */
  const matchSharedText = () => {
    const shared = text.toString();
    if (model.getValue(monaco.editor.EndOfLinePreference.LF) !== shared) model.setValue(shared);
    // Offsets only agree between devices if line breaks are one character everywhere.
    model.setEOL(monaco.editor.EndOfLineSequence.LF);
  };

  const currentSelection = (): SharedSelection | null => {
    const selection = editor.getSelection();
    if (!selection) return null;
    return toSharedSelection(
      text,
      model.getOffsetAt({
        lineNumber: selection.selectionStartLineNumber,
        column: selection.selectionStartColumn,
      }),
      model.getOffsetAt(selection.getPosition())
    );
  };

  const restoreSelection = (saved: SharedSelection | null) => {
    const offsets = fromSharedSelection(text, saved);
    if (!offsets) return;
    const anchor = model.getPositionAt(offsets.anchor);
    const head = model.getPositionAt(offsets.head);
    const next = new monaco.Selection(
      anchor.lineNumber,
      anchor.column,
      head.lineNumber,
      head.column
    );
    // Skipping no-op moves avoids disturbing on-screen keyboards mid-word.
    if (!editor.getSelection()?.equalsSelection(next)) editor.setSelection(next);
  };

  const shareSelection = () => {
    const selection = currentSelection();
    if (selection) awareness.setLocalStateField('selection', selection);
  };

  const stepPastHashLines = (changes: readonly TextChange[]) => {
    const selection = editor.getSelection();
    if (!selection?.isEmpty()) return;
    const caret = model.getOffsetAt(selection.getPosition());
    const next = caretPastHashLines(caret, changes);
    if (next === caret) return;
    editor.setPosition(model.getPositionAt(next));
    shareSelection();
  };

  // --- Other people's cursors ---
  const highlights = editor.createDecorationsCollection([]);
  const carets = new Map<number, Caret>();

  const drawPeople = () => {
    const seen = new Set<number>();
    const decorations: monaco.editor.IModelDeltaDecoration[] = [];
    const colors = cursorColors(awareness.getStates().keys());
    awareness.getStates().forEach((state, clientId) => {
      if (clientId === doc.clientID) return;
      const offsets = fromSharedSelection(text, state.selection);
      if (!offsets) return;
      seen.add(clientId);
      const color = `shared-color-${colors.get(clientId)}`;
      const head = model.getPositionAt(offsets.head);
      if (offsets.anchor !== offsets.head) {
        decorations.push({
          range: monaco.Range.fromPositions(
            model.getPositionAt(Math.min(offsets.anchor, offsets.head)),
            model.getPositionAt(Math.max(offsets.anchor, offsets.head))
          ),
          options: { className: `shared-selection ${color}` },
        });
      }
      let caret = carets.get(clientId);
      if (!caret) {
        caret = new Caret(clientId);
        carets.set(clientId, caret);
        editor.addContentWidget(caret);
      }
      caret.update(
        head,
        cleanName(state.name) || 'Guest',
        color,
        editor.getOption(monaco.editor.EditorOption.lineHeight)
      );
      editor.layoutContentWidget(caret);
    });
    highlights.set(decorations);
    for (const [clientId, caret] of carets) {
      if (seen.has(clientId)) continue;
      caret.dispose();
      editor.removeContentWidget(caret);
      carets.delete(clientId);
    }
  };

  // --- Text ---
  const rememberSelection = () => {
    if (!busy) selectionBefore = currentSelection();
  };

  const onSharedText = (event: Y.YTextEvent) => {
    exclusively(() => {
      const changes = remoteChanges(event.delta);
      for (const change of changes) {
        const start = model.getPositionAt(change.rangeOffset);
        const end = model.getPositionAt(change.rangeOffset + change.rangeLength);
        model.applyEdits([{ range: monaco.Range.fromPositions(start, end), text: change.text }]);
      }
      matchSharedText();
      restoreSelection(selectionBefore);
      stepPastHashLines(changes);
    });
    drawPeople();
  };

  busy = true;
  matchSharedText();
  busy = false;

  doc.on('beforeAllTransactions', rememberSelection);
  text.observe(onSharedText);
  awareness.on('change', drawPeople);

  const disposables: monaco.IDisposable[] = [
    model.onDidChangeContent((event) => {
      exclusively(() => {
        applyLocalChanges(text, event.changes, origin);
        // Rare, but an odd line ending in pasted text must not shift everyone's offsets.
        if (model.getValue() !== text.toString()) matchSharedText();
      });
    }),
    editor.onDidChangeCursorSelection(() => {
      if (!busy) shareSelection();
    }),
    // Monaco's own undo would also undo other people's edits.
    editor.addAction({
      id: 'shared-pad-undo',
      label: 'Undo my last edit',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyZ],
      run: () => void undo.undo(),
    }),
    editor.addAction({
      id: 'shared-pad-redo',
      label: 'Redo my last edit',
      keybindings: [
        monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyZ,
        monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyY,
      ],
      run: () => void undo.redo(),
    }),
  ];

  shareSelection();
  drawPeople();

  return () => {
    disposables.forEach((d) => d.dispose());
    doc.off('beforeAllTransactions', rememberSelection);
    text.unobserve(onSharedText);
    awareness.off('change', drawPeople);
    undo.destroy();
    highlights.clear();
    carets.forEach((caret) => {
      caret.dispose();
      editor.removeContentWidget(caret);
    });
    carets.clear();
  };
}

const NAME_VISIBLE_MS = 2500;

/**
 * A coloured caret, drawn over the editor. Its name tag shows while the person is
 * active, then fades so it does not cover the lyrics.
 */
class Caret implements monaco.editor.IContentWidget {
  private readonly node = document.createElement('div');
  private readonly label = document.createElement('span');
  private position: monaco.IPosition | null = null;
  private color = '';
  private hideTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly clientId: number) {
    this.node.className = 'shared-caret';
    this.node.setAttribute('aria-hidden', 'true');
    this.label.className = 'shared-caret-name';
    this.node.append(this.label);
  }

  update(position: monaco.IPosition, name: string, color: string, height: number): void {
    const moved = !this.position || !monaco.Position.equals(this.position, position);
    const active = moved || this.label.textContent !== name;
    this.position = position;
    this.node.style.height = `${height}px`;
    if (this.color !== color) {
      // Can change when people come and go. That alone does not bring the name tag back.
      if (this.color) this.node.classList.remove(this.color);
      this.node.classList.add(color);
      this.color = color;
    }
    this.label.textContent = name;
    if (!active) return;
    this.node.classList.remove('shared-caret-idle');
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(
      () => this.node.classList.add('shared-caret-idle'),
      NAME_VISIBLE_MS
    );
  }

  dispose(): void {
    clearTimeout(this.hideTimer);
  }

  getId(): string {
    return `shared-caret-${this.clientId}`;
  }

  getDomNode(): HTMLElement {
    return this.node;
  }

  getPosition(): monaco.editor.IContentWidgetPosition | null {
    return (
      this.position && {
        position: this.position,
        preference: [monaco.editor.ContentWidgetPositionPreference.EXACT],
        // Next to the word, not after the syllable count at the end of the line
        positionAffinity: monaco.editor.PositionAffinity.LeftOfInjectedText,
      }
    );
  }
}
