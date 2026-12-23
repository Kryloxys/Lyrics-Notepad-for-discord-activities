import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import {
  DEFAULT_SETTINGS,
  DROP_INTERVAL_OPTIONS,
  WORD_COUNT_OPTIONS,
  type FreestylePrompt,
} from '../freestyle/prompts';

/** How long each person waits for the one before them to act, in ms. */
export const TAKEOVER_MS = 1500;

const KEY = 'prompt';
const MAX_TEXT_LENGTH = 80;

export interface SharedPromptState {
  prompt: FreestylePrompt;
  /** When the current countdown began, on this device's clock. */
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
 */
export class SharedPromptStore {
  private state: SharedPromptState | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly map: Y.Map<unknown>;

  constructor(
    doc: Y.Doc,
    private readonly awareness: Awareness,
    private readonly now: () => number = Date.now
  ) {
    this.map = doc.getMap('freestyle');
    this.map.observe((_event, transaction) => this.read(transaction.local));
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

  /**
   * This person's place in line, starting at 0. The first in line deals new
   * words when time runs out. The rest step in only if that did not happen,
   * for example because the first person's phone went to sleep.
   */
  turn(): number {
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
    if (before && before.prompt.drop === prompt.drop && before.prompt.running === prompt.running) {
      startedAt = before.startedAt;
    } else if (!before && !local) {
      // Joined partway through a countdown. Device clocks differ a little, so the
      // sender's time is used only here and kept within one countdown.
      const at = Number((raw as { at?: unknown }).at);
      const elapsed = Number.isFinite(at) ? now - at : 0;
      startedAt = now - Math.min(Math.max(elapsed, 0), prompt.dropSeconds * 1000);
    }
    this.state = { prompt, startedAt };
    for (const listener of this.listeners) listener();
  }
}
