import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';

/**
 * Keeps a Yjs document the same on every device in a room, over a channel that
 * may lose, repeat or reorder messages.
 *
 *  - `sync` says "this is what I have". Anyone who has something else replies
 *    with what is missing. Sent on connecting, and regularly to repair losses.
 *  - `data` carries text changes and/or a cursor. Large ones are sent in parts.
 *
 * Applying the same Yjs change twice, or in the wrong order, is harmless.
 */
export type WireMessage =
  | { t: 'sync'; from: number; have: string; hello: boolean }
  | { t: 'data'; from: number; id: number; part: number; parts: number; text?: string; cursor?: string };

export interface Transport {
  /** `onOpen` is called again after every reconnection. */
  open(handlers: {
    onMessage: (message: unknown) => void;
    onOpen: () => void;
    onClose: () => void;
  }): void;
  send(message: WireMessage): void;
  close(): void;
}

export interface ProviderOptions {
  /** Shortest gap between messages while typing, in ms. */
  sendInterval?: number;
  /** Gap between repair checks, in ms. */
  syncInterval?: number;
  /** Longest encoded text in one message. The free plan allows 256 KB in total. */
  maxPartLength?: number;
}

/** Marks changes that came from the network, so they are not sent back. */
export const REMOTE_ORIGIN = Symbol('shared-pad-remote');

const MAX_PARTS = 64;
const PARTIAL_TTL_MS = 30_000;

export class SharedPadProvider {
  readonly awareness: Awareness;
  private connected = false;
  private destroyed = false;
  private pendingUpdates: Uint8Array[] = [];
  private cursorPending = false;
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private syncTimer: ReturnType<typeof setInterval>;
  private nextId = 1;
  private readonly partials = new Map<string, { parts: string[]; got: number; at: number }>();
  private readonly sendInterval: number;
  private readonly maxPartLength: number;

  constructor(
    readonly doc: Y.Doc,
    private readonly transport: Transport,
    private readonly onStatus: (connected: boolean) => void = () => {},
    { sendInterval = 100, syncInterval = 15_000, maxPartLength = 120_000 }: ProviderOptions = {}
  ) {
    this.sendInterval = sendInterval;
    this.maxPartLength = maxPartLength;
    this.awareness = new Awareness(doc);
    doc.on('update', this.handleDocUpdate);
    this.awareness.on('update', this.handleAwarenessUpdate);
    this.syncTimer = setInterval(() => this.sendSync(false), syncInterval);

    transport.open({
      onMessage: this.handleMessage,
      onOpen: () => {
        if (this.destroyed) return;
        this.connected = true;
        this.sendSync(true);
        this.cursorPending = true;
        this.flush();
        this.onStatus(true);
      },
      onClose: () => {
        if (this.destroyed || !this.connected) return;
        this.connected = false;
        this.onStatus(false);
      },
    });
  }

  /** Asks the others for anything missed while the network was down. */
  catchUp(): void {
    this.sendSync(true);
  }

  /** Tells the others we left, then disconnects. */
  destroy(): void {
    if (this.destroyed) return;
    removeAwarenessStates(this.awareness, [this.doc.clientID], 'local');
    this.flush();
    this.destroyed = true;
    this.connected = false;
    if (this.sendTimer) clearTimeout(this.sendTimer);
    clearInterval(this.syncTimer);
    this.doc.off('update', this.handleDocUpdate);
    this.awareness.off('update', this.handleAwarenessUpdate);
    this.awareness.destroy();
    this.transport.close();
  }

  private handleDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE_ORIGIN) return;
    // While disconnected there is nothing to queue: reconnecting compares
    // documents, which picks up everything typed in the meantime.
    if (!this.connected) return;
    this.pendingUpdates.push(update);
    this.scheduleFlush();
  };

  private handleAwarenessUpdate = (_changes: unknown, origin: unknown) => {
    if (origin !== 'local' || !this.connected) return;
    this.cursorPending = true;
    this.scheduleFlush();
  };

  private scheduleFlush(): void {
    if (this.sendTimer) return;
    // Slow down as the room fills up, to share the plan's message allowance.
    const people = this.awareness.getStates().size;
    const wait = Math.max(this.sendInterval, Math.min(500, people * 40));
    this.sendTimer = setTimeout(() => this.flush(), this.sendInterval === 0 ? 0 : wait);
  }

  private flush(): void {
    if (this.sendTimer) clearTimeout(this.sendTimer);
    this.sendTimer = null;
    const updates = this.pendingUpdates;
    const withCursor = this.cursorPending;
    this.pendingUpdates = [];
    this.cursorPending = false;
    if (!this.connected || (updates.length === 0 && !withCursor)) return;
    this.sendData(
      updates.length > 0 ? Y.mergeUpdates(updates) : null,
      withCursor ? encodeAwarenessUpdate(this.awareness, [this.doc.clientID]) : null
    );
  }

  private sendData(update: Uint8Array | null, cursor: Uint8Array | null): void {
    const text = update ? toBase64(update) : '';
    const parts = Math.max(1, Math.ceil(text.length / this.maxPartLength));
    if (parts > MAX_PARTS) {
      console.warn('Rhymer’s Notepad: the shared pad is too large to send');
      return;
    }
    const id = this.nextId++;
    for (let part = 0; part < parts; part++) {
      const slice = text.slice(part * this.maxPartLength, (part + 1) * this.maxPartLength);
      this.transport.send({
        t: 'data',
        from: this.doc.clientID,
        id,
        part,
        parts,
        ...(slice ? { text: slice } : {}),
        ...(cursor && part === 0 ? { cursor: toBase64(cursor) } : {}),
      });
    }
  }

  private sendSync(hello: boolean): void {
    if (!this.connected) return;
    // A snapshot also lists deletions. A plain state vector does not, so a lost
    // deletion would never be noticed.
    const have = toBase64(Y.encodeSnapshot(Y.snapshot(this.doc)));
    this.transport.send({ t: 'sync', from: this.doc.clientID, have, hello });
  }

  private handleMessage = (raw: unknown): void => {
    if (this.destroyed) return;
    try {
      const message = raw as WireMessage;
      if (!message || typeof message !== 'object' || message.from === this.doc.clientID) return;
      if (message.t === 'sync') this.handleSync(message);
      else if (message.t === 'data') this.handleData(message);
    } catch (err) {
      console.warn('Rhymer’s Notepad: ignored a damaged shared pad message', err);
    }
  };

  private handleSync(message: Extract<WireMessage, { t: 'sync' }>): void {
    const theirs = Y.decodeSnapshot(fromBase64(message.have));
    const same = Y.equalSnapshots(theirs, Y.snapshot(this.doc));
    const cursor = message.hello
      ? encodeAwarenessUpdate(this.awareness, [this.doc.clientID])
      : null;
    if (!same) {
      this.sendData(Y.encodeStateAsUpdate(this.doc, Y.encodeStateVector(theirs.sv)), cursor);
      // They may also have things we lack, such as edits made while offline.
      if (message.hello) this.sendSync(false);
    } else if (cursor) {
      this.sendData(null, cursor);
    }
  }

  private handleData(message: Extract<WireMessage, { t: 'data' }>): void {
    if (typeof message.cursor === 'string') {
      applyAwarenessUpdate(this.awareness, fromBase64(message.cursor), REMOTE_ORIGIN);
    }
    if (typeof message.text !== 'string') return;
    const text = this.collect(message, message.text);
    if (text !== null) Y.applyUpdate(this.doc, fromBase64(text), REMOTE_ORIGIN);
  }

  /** Returns the whole text once every part has arrived, otherwise null. */
  private collect(message: Extract<WireMessage, { t: 'data' }>, slice: string): string | null {
    const { from, id, part, parts } = message;
    if (parts === 1) return slice;
    if (!Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS) return null;
    if (!Number.isInteger(part) || part < 0 || part >= parts) return null;

    const now = Date.now();
    for (const [key, partial] of this.partials) {
      if (now - partial.at > PARTIAL_TTL_MS) this.partials.delete(key);
    }
    const key = `${from}:${id}:${parts}`;
    const entry = this.partials.get(key) ?? { parts: new Array<string>(parts), got: 0, at: now };
    this.partials.set(key, entry);
    if (entry.parts[part] === undefined) {
      entry.parts[part] = slice;
      entry.got += 1;
    }
    entry.at = now;
    if (entry.got < parts) return null;
    this.partials.delete(key);
    return entry.parts.join('');
  }
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
