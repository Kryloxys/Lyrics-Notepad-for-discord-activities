import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { TAKEOVER_MS } from './sharedPrompt';

/** Turn lengths people can choose, in seconds. */
export const TURN_SECONDS_OPTIONS = [30, 60, 90] as const;
export const DEFAULT_TURN_SECONDS = 60;
/** Longest line kept, counting people who dropped out. */
export const MAX_LINE = 50;

/** After reconnecting or waking up, time to hear from the others before acting, in ms. */
export const SETTLE_MS = 3000;
/** A timer this late means the device was asleep, in ms. */
const LATE_MS = 2000;

const MAX_ID = 0xffffffff;
const TURN_NUMBERS = 2 ** 31;

export interface Turn {
  /** Goes up by one each turn, so two devices ending the same turn agree. */
  n: number;
  /** Who is rapping. */
  id: number;
  seconds: number;
}

export interface TurnQueueState {
  /** Everyone who joined, in order, including people who dropped out for now. */
  line: number[];
  running: boolean;
  /** The current turn or, while stopped, the one that was interrupted. */
  turn: Turn | null;
  /** When the current turn began, on this device's clock. */
  startedAt: number;
  /** Length of the turns still to come. */
  seconds: number;
}

const isId = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_ID;

function cleanSeconds(value: unknown): number {
  return (TURN_SECONDS_OPTIONS as readonly unknown[]).includes(value)
    ? (value as number)
    : DEFAULT_TURN_SECONDS;
}

/** The queue arrives from other people's devices, so check every field. */
export function parseTurn(input: unknown): Turn | null {
  if (!input || typeof input !== 'object') return null;
  const { n, id, seconds } = input as Partial<Record<keyof Turn, unknown>>;
  if (!Number.isInteger(n) || (n as number) < 0 || (n as number) >= TURN_NUMBERS) return null;
  if (!isId(id)) return null;
  return { n: n as number, id, seconds: cleanSeconds(seconds) };
}

/** Who raps after the current turn, in order. While stopped, who raps first. */
export function comingUp(
  { line, running, turn }: Pick<TurnQueueState, 'line' | 'running' | 'turn'>,
  isHere: (id: number) => boolean
): number[] {
  const at = turn ? line.indexOf(turn.id) : -1;
  const from = at === -1 ? 0 : running ? at + 1 : at;
  return [...line.slice(from), ...line.slice(0, from)].filter(
    (id) => isHere(id) && !(running && id === turn?.id)
  );
}

/**
 * The line of people waiting to rap, and whose turn it is. It lives in the same
 * Yjs document as the lyrics. The line does not change when a turn ends: the turn
 * just moves to the next person in it, and from the last back to the first.
 *
 * This also ends turns on time, whether or not the queue is on screen.
 */
export class TurnQueueStore {
  private state: TurnQueueState = {
    line: [],
    running: false,
    turn: null,
    startedAt: 0,
    seconds: DEFAULT_TURN_SECONDS,
  };
  private readonly listeners = new Set<() => void>();
  private readonly list: Y.Array<unknown>;
  private readonly map: Y.Map<unknown>;

  /** False until something has arrived, so a turn seen first is one already under way. */
  private caughtUp = false;
  private online = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When this device first saw the current turn. */
  private seenAt = 0;
  private rapperSeen = false;
  /** When this device noticed that the current rapper left or dropped out. */
  private goneAt: number | null = null;
  private notBefore = 0;
  /** The last turn this device woke up late for. */
  private lateFor = -1;

  constructor(
    private readonly doc: Y.Doc,
    private readonly awareness: Awareness,
    private readonly now: () => number = () => Date.now()
  ) {
    this.list = doc.getArray('turn-line');
    this.map = doc.getMap('turn-queue');
    this.list.observe((_event, transaction) => this.read(transaction.local));
    this.map.observe((_event, transaction) => this.read(transaction.local));
    awareness.on('change', () => this.schedule());
    this.read(false);
  }

  get = (): TurnQueueState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Turns only end from this device while it is connected. */
  setOnline(online: boolean): void {
    if (online && !this.online) this.notBefore = this.now() + SETTLE_MS;
    this.online = online;
    this.schedule();
  }

  join(): void {
    const me = this.awareness.clientID;
    if (this.state.line.includes(me)) return;
    this.doc.transact(() => {
      if (this.list.length >= MAX_LINE) {
        // Make room by letting go of repeats and people who dropped out
        const kept = new Set<unknown>([me]);
        this.remove((id) => {
          if (!isId(id) || !this.isHere(id) || kept.has(id)) return true;
          kept.add(id);
          return false;
        });
      }
      if (this.list.length < MAX_LINE) this.list.push([me]);
    });
  }

  leave(): void {
    const me = this.awareness.clientID;
    if (!this.state.line.includes(me)) return;
    const { running, turn } = this.state;
    this.doc.transact(() => {
      if (turn?.id === me) {
        // Pass the turn on first, while my place in line is still known
        const next = this.comingUp().find((id) => id !== me);
        if (next !== undefined) this.setTurn(next);
        else if (running) this.map.set('running', false);
      }
      this.remove((id) => id === me);
    });
  }

  start(): void {
    if (this.state.running) return;
    const [first] = this.comingUp();
    if (first === undefined) return;
    this.doc.transact(() => {
      this.setTurn(first);
      this.map.set('running', true);
    });
  }

  stop(): void {
    if (this.state.running) this.map.set('running', false);
  }

  /**
   * Ends turn `n` and moves on to the next person. Does nothing if that turn is
   * already over, so ending it twice does not skip anyone.
   */
  advance(n: number): void {
    const { running, turn, line } = this.state;
    if (!running || turn?.n !== n) return;
    const alone = line.includes(turn.id) && this.isHere(turn.id) ? turn.id : undefined;
    const next = this.comingUp()[0] ?? alone;
    if (next === undefined) this.stop();
    else this.setTurn(next);
  }

  /** Applies from the next turn. */
  setSeconds(seconds: number): void {
    this.map.set('seconds', cleanSeconds(seconds));
  }

  private isHere = (id: number): boolean => this.awareness.getStates().has(id);

  private comingUp(): number[] {
    return comingUp(this.state, this.isHere);
  }

  private setTurn(id: number): void {
    const n = ((this.state.turn?.n ?? -1) + 1) % TURN_NUMBERS;
    this.map.set('turn', { n, id, seconds: this.state.seconds, at: this.now() });
  }

  private remove(unwanted: (value: unknown) => boolean): void {
    const at = this.list.toArray().flatMap((value, i) => (unwanted(value) ? [i] : []));
    for (const i of at.reverse()) this.list.delete(i, 1);
  }

  private read(local: boolean): void {
    const raw = this.map.get('turn');
    const turn = parseTurn(raw);
    const running = turn !== null && this.map.get('running') === true;
    const before = this.state;
    const now = this.now();
    let { startedAt } = before;
    if (running !== before.running || turn?.n !== before.turn?.n || turn?.id !== before.turn?.id) {
      startedAt = now;
      if (turn && !this.caughtUp && !local) {
        // Joined partway through a turn. Device clocks differ a little, so the
        // sender's time is used only here, only for show, and kept within one turn.
        const at = (raw as { at?: unknown }).at;
        const elapsed = typeof at === 'number' && Number.isFinite(at) ? now - at : 0;
        startedAt = now - Math.min(Math.max(elapsed, 0), turn.seconds * 1000);
      }
      this.seenAt = now;
      this.rapperSeen = false;
      this.goneAt = null;
    }
    if (this.list.length > 0 || this.map.size > 0) this.caughtUp = true;
    this.state = {
      line: Array.from(new Set(this.list.slice(0, MAX_LINE).filter(isId))),
      running,
      turn,
      startedAt,
      seconds: cleanSeconds(this.map.get('seconds')),
    };
    this.schedule();
    for (const listener of this.listeners) listener();
  }

  /**
   * Sets the timer that ends the current turn. The rapper's own device goes first.
   * The rest step in one by one only if that did not happen.
   */
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const { running, turn, line } = this.state;
    if (!running || !turn) return;

    const inLine = line.includes(turn.id);
    if (inLine && this.isHere(turn.id)) {
      this.rapperSeen = true;
      this.goneAt = null;
    } else if (!inLine || this.rapperSeen) {
      this.goneAt ??= this.now();
    }
    // Otherwise I only just joined and may not have heard from the rapper yet
    if (!this.online) return;

    const ends = Math.min(this.goneAt ?? Infinity, this.seenAt + turn.seconds * 1000);
    const due = Math.max(ends, this.notBefore) + this.place(turn.id) * TAKEOVER_MS;
    this.timer = setTimeout(() => {
      if (this.now() - due > LATE_MS && this.lateFor !== turn.n) {
        // This device was asleep. The others have probably moved on already.
        this.lateFor = turn.n;
        this.notBefore = this.now() + SETTLE_MS;
        this.schedule();
      } else {
        this.advance(turn.n);
      }
    }, Math.max(0, due - this.now()));
  }

  /** This person's place among the devices that can end the turn, starting at 0. */
  private place(rapper: number): number {
    const me = this.awareness.clientID;
    if (me === rapper) return 0;
    const others = Array.from(this.awareness.getStates().keys())
      .filter((id) => id !== rapper)
      .sort((a, b) => a - b);
    return Math.max(0, others.indexOf(me)) + (this.goneAt === null ? 1 : 0);
  }
}
