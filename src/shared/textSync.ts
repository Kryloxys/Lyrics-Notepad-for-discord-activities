import * as Y from 'yjs';
import { isUseWordsLine } from '../freestyle/useWords';

/** The part of a Monaco content change that matters here. */
export interface TextChange {
  rangeOffset: number;
  rangeLength: number;
  text: string;
}

/** Copies an edit made in the editor into the shared text. */
export function applyLocalChanges(
  text: Y.Text,
  changes: readonly TextChange[],
  origin: unknown
): void {
  // Offsets refer to the text before the edit, so work from the end backwards.
  const ordered = [...changes].sort((a, b) => b.rangeOffset - a.rangeOffset);
  text.doc?.transact(() => {
    for (const change of ordered) {
      if (change.rangeLength > 0) text.delete(change.rangeOffset, change.rangeLength);
      if (change.text) text.insert(change.rangeOffset, change.text.replace(/\r\n?/g, '\n'));
    }
  }, origin);
}

/** Turns a shared change into edits, each relative to the text after the previous one. */
export function remoteChanges(delta: Y.YTextEvent['delta']): TextChange[] {
  const changes: TextChange[] = [];
  let index = 0;
  for (const op of delta) {
    if (op.retain !== undefined) {
      index += op.retain;
    } else if (op.delete !== undefined) {
      changes.push({ rangeOffset: index, rangeLength: op.delete, text: '' });
    } else if (typeof op.insert === 'string') {
      changes.push({ rangeOffset: index, rangeLength: 0, text: op.insert });
      index += op.insert.length;
    }
  }
  return changes;
}

/**
 * Where a caret belongs after shared changes. A `#use-words` list put in at the caret
 * goes above it: letters typed in front of the list would stop it being one.
 */
export function caretPastList(caret: number, changes: readonly TextChange[]): number {
  const list = changes.find((c) => c.rangeOffset === caret && isUseWordsLine(c.text))?.text;
  if (!list) return caret;
  const lineBreak = list.indexOf('\n');
  return caret + (lineBreak < 0 ? list.length : lineBreak + 1);
}

export interface SharedSelection {
  anchor: unknown;
  head: unknown;
}

/**
 * Remembers a selection by the characters around it, so it stays put when
 * someone edits earlier in the text. A caret sticks to the character before it,
 * so two people typing at the same spot do not end up inside each other's words.
 */
export function toSharedSelection(text: Y.Text, anchor: number, head: number): SharedSelection {
  const side = (offset: number, other: number) => (offset < other ? 0 : -1);
  const encode = (offset: number, assoc: number) =>
    Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, offset, assoc));
  return { anchor: encode(anchor, side(anchor, head)), head: encode(head, side(head, anchor)) };
}

export function fromSharedSelection(
  text: Y.Text,
  selection: unknown
): { anchor: number; head: number } | null {
  const doc = text.doc;
  if (!doc || !selection || typeof selection !== 'object') return null;
  try {
    const decode = (json: unknown) => {
      const position = Y.createAbsolutePositionFromRelativePosition(
        Y.createRelativePositionFromJSON(json),
        doc
      );
      return position?.type === text ? position.index : null;
    };
    const { anchor, head } = selection as SharedSelection;
    const a = decode(anchor);
    const h = decode(head);
    return a === null || h === null ? null : { anchor: a, head: h };
  } catch {
    return null;
  }
}
