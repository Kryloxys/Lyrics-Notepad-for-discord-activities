import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import {
  DEFAULT_SETTINGS,
  DROP_INTERVAL_OPTIONS,
  WORD_COUNT_OPTIONS,
  dealWords,
  type FreestylePrompt,
} from '../freestyle/prompts';

/** How long each person waits for the one before them to act, in ms. */
export const TAKEOVER_MS = 1500;
/** After reconnecting or waking up, time to hear from the others before acting, in ms. */
export const SETTLE_MS = 3000;
/** A timer this late means the device was asleep, in ms. */
const LATE_MS = 2000;

const KEY = 'prompt';
const MAX_TEXT_LENGTH = 80;

export interface SharedPromptState {
  prompt: FreestylePrompt;
  /** When the current countdown began, on this device's clock. Only for show. */
  startedAt: number;
}

function cleanText(input: unknown): string {
  if (typeof input !== 'string') return '';
  return Array.from(input.slice(0, 400).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ').trim())
    .slice(0, MAX_TEXT_LENGTH)
    .join('');
}

/** Prompts arrive from other people's devices, so check every field. */
export function parsePrompt(input: unknown): FreestylePrompt | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<Record<keyof FreestylePrompt, unknown>>;
  const topic = cleanText(raw.topic);
  const words = Array.isArray(raw.words)
    ? Array.from(new Set(raw.words.slice(0, 5).map(cleanText).filter(Boolean)))
    : [];
  if (!topic || words.length === 0) return null;
  const pick = (options: readonly number[], value: unknown, fallback: number) =>
    options.includes(value as number) ? (value as number) : fallback;
  return {
    topic,
    words,
    pool:
      raw.pool === 'everyday' || raw.pool === 'challenge' || raw.pool === 'mixed'
        ? raw.pool
        : DEFAULT_SETTINGS.pool,
    wordCount: pick(WORD_COUNT_OPTIONS, raw.wordCount, DEFAULT_SETTINGS.wordCount),
    dropSeconds: pick(DROP_INTERVAL_OPTIONS, raw.dropSeconds, DEFAULT_SETTINGS.dropSeconds),
    running: raw.running === true,
    drop: cleanText(raw.drop),
  };
}

/**
 * The freestyle prompt everyone on the shared pad sees. It lives in the same Yjs
 * document as the lyrics, so it is synced and repaired along with them.
 *
 * This also deals new words on time, whether or not the prompt is on screen.
 */
export class SharedPromptStore {
  private state: SharedPromptState | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly map: Y.Map<unknown>;

  private online = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When this device first saw the current words. */
  private seenAt = 0;
  private notBefore = 0;
  /** The words this device last woke up late for. Null stands for no prompt yet. */
  private lateFor: string | null | undefined;
  private firstPrompt: (() => FreestylePrompt) | null = null;

  constructor(
    doc: Y.Doc,
    private readonly awareness: Awareness,
    private readonly now: () => number = () => Date.now()
  ) {
    this.map = doc.getMap('freestyle');
    this.map.observe((_event, transaction) => this.read(transaction.local));
    awareness.on('change', () => this.schedule());
    this.read(false);
  }

  /** Null until someone on the pad has shared a prompt. */
  get = (): SharedPromptState | null => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  set(prompt: FreestylePrompt): void {
    this.map.set(KEY, { ...prompt, at: this.now() });
  }

  /** Words are only dealt from this device while it is connected. */
  setOnline(online: boolean): void {
    if (online && !this.online) this.notBefore = this.now() + SETTLE_MS;
    this.online = online;
    this.schedule();
  }

  /**
   * Shares this prompt if it turns out that nobody on the pad has shared one yet.
   * Returns a function that takes the offer back.
   */
  offerFirst(prompt: () => FreestylePrompt): () => void {
    this.firstPrompt = prompt;
    this.schedule();
    return () => {
      if (this.firstPrompt === prompt) this.firstPrompt = null;
      this.schedule();
    };
  }

  /**
   * This person's place in line, starting at 0. The first in line deals new
   * words when time runs out. The rest step in only if that did not happen,
   * for example because the first person's phone went to sleep.
   */
  private place(): number {
    const ids = Array.from(this.awareness.getStates().keys()).sort((a, b) => a - b);
    return Math.max(0, ids.indexOf(this.awareness.clientID));
  }

  private read(local: boolean): void {
    const raw = this.map.get(KEY);
    const prompt = parsePrompt(raw);
    if (!prompt) return;
    const now = this.now();
    const before = this.state;
    let startedAt = now;
    let seenAt = now;
    if (before && before.prompt.drop === prompt.drop && before.prompt.running === prompt.running) {
      startedAt = before.startedAt;
      seenAt = this.seenAt;
    } else if (!before && !local) {
      // Joined partway through a countdown. Device clocks differ a little, so the
      // sender's time is used only here, only for show, and kept within one countdown.
      const at = Number((raw as { at?: unknown }).at);
      const elapsed = Number.isFinite(at) ? now - at : 0;
      startedAt = now - Math.min(Math.max(elapsed, 0), prompt.dropSeconds * 1000);
    }
    this.seenAt = seenAt;
    this.state = { prompt, startedAt };
    this.schedule();
    for (const listener of this.listeners) listener();
  }

  /** Sets the timer that deals the next words, or shares the first prompt. */
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.online) return;

    const prompt = this.state?.prompt;
    if (prompt ? !prompt.running || prompt.dropSeconds === 0 : !this.firstPrompt) return;
    const ends = prompt ? this.seenAt + prompt.dropSeconds * 1000 : 0;
    const due = Math.max(ends, this.notBefore) + this.place() * TAKEOVER_MS;
    this.timer = setTimeout(() => {
      const current = prompt?.drop ?? null;
      if (this.now() - due > LATE_MS && this.lateFor !== current) {
        // This device was asleep. The others have probably moved on already.
        this.lateFor = current;
        this.notBefore = this.now() + SETTLE_MS;
        this.schedule();
      } else if (prompt) {
        this.set(dealWords(prompt));
      } else if (this.firstPrompt) {
        this.set(this.firstPrompt());
      }
    }, Math.max(0, due - this.now()));
  }
}
