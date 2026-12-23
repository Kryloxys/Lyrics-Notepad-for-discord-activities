import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import type { FreestylePrompt } from '../freestyle/prompts';
import { SETTLE_MS, SharedPromptStore, TAKEOVER_MS, parsePrompt } from './sharedPrompt';

const PROMPT: FreestylePrompt = {
  topic: 'The comeback',
  words: ['storm', 'crown'],
  pool: 'everyday',
  wordCount: 2,
  dropSeconds: 10,
  running: true,
  drop: 'a',
};

function person(now: () => number = Date.now) {
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  return { doc, awareness, store: new SharedPromptStore(doc, awareness, now) };
}
const sync = (from: Y.Doc, to: Y.Doc) => Y.applyUpdate(to, Y.encodeStateAsUpdate(from));

test('everyone gets the same prompt and is told when it changes', (t) => {
  const a = person();
  const b = person();
  t.after(() => [a, b].forEach((p) => p.awareness.destroy()));
  let calls = 0;
  b.store.subscribe(() => (calls += 1));
  assert.equal(b.store.get(), null);
  a.store.set(PROMPT);
  sync(a.doc, b.doc);
  assert.deepEqual(b.store.get()?.prompt, PROMPT);
  assert.deepEqual(a.store.get()?.prompt, PROMPT);
  assert.equal(calls, 1);
});

test('two people changing the prompt at once end up with the same one', (t) => {
  const a = person();
  const b = person();
  t.after(() => [a, b].forEach((p) => p.awareness.destroy()));
  a.store.set({ ...PROMPT, topic: 'From A', drop: 'x' });
  b.store.set({ ...PROMPT, topic: 'From B', drop: 'y' });
  sync(a.doc, b.doc);
  sync(b.doc, a.doc);
  assert.deepEqual(a.store.get()?.prompt, b.store.get()?.prompt);
});

test('joining late picks up the countdown partway, whatever the clocks say', (t) => {
  let time = 100_000;
  const a = person(() => time);
  a.store.set(PROMPT);
  const joinAt = (clock: number) => {
    const p = person(() => clock);
    t.after(() => p.awareness.destroy());
    sync(a.doc, p.doc);
    return clock - p.store.get()!.startedAt;
  };
  t.after(() => a.awareness.destroy());
  assert.equal(joinAt(104_000), 4_000);
  assert.equal(joinAt(900_000), 10_000);
  assert.equal(joinAt(50_000), 0);
});

test('a new topic keeps the countdown, new words restart it', (t) => {
  let time = 1_000;
  const a = person(() => time);
  t.after(() => a.awareness.destroy());
  a.store.set(PROMPT);
  time = 5_000;
  a.store.set({ ...PROMPT, topic: 'Your crew' });
  assert.equal(a.store.get()?.startedAt, 1_000);
  a.store.set({ ...PROMPT, drop: 'b' });
  assert.equal(a.store.get()?.startedAt, 5_000);
});

test('damaged or hostile prompts are cleaned or ignored', () => {
  assert.equal(parsePrompt(null), null);
  assert.equal(parsePrompt({ topic: 'x', words: 'nope' }), null);
  assert.equal(parsePrompt({ topic: '', words: ['a'] }), null);
  const p = parsePrompt({
    topic: `Hi\u202Ethere${'x'.repeat(500)}`,
    words: ['a', 'a', 3, 'b', 'c', 'd', 'e'],
    pool: 'evil',
    wordCount: 999,
    dropSeconds: 0.001,
    running: 'yes',
  });
  assert.ok(p);
  assert.equal(p.topic.length, 80);
  assert.ok(!p.topic.includes('\u202E'));
  assert.deepEqual(p.words, ['a', 'b', 'c']);
  assert.deepEqual([p.pool, p.wordCount, p.dropSeconds, p.running], ['everyday', 3, 0, false]);
});

const NET = 'net';
const DROP = PROMPT.dropSeconds * 1000;

interface Peer {
  id: number;
  doc: Y.Doc;
  awareness: Awareness;
  store: SharedPromptStore;
  connected: boolean;
}

/** Devices on one pad. Messages arrive at once unless a device is cut off. */
class Room {
  readonly peers: Peer[] = [];

  constructor(private readonly t: TestContext) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  }

  /** `skew` is how far this device's clock is wrong, in ms. */
  add(id: number, { skew = 0, connect = true } = {}): Peer {
    const doc = new Y.Doc();
    doc.clientID = id;
    const awareness = new Awareness(doc);
    const store = new SharedPromptStore(doc, awareness, () => Date.now() + skew);
    const peer: Peer = { id, doc, awareness, store, connected: false };
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === NET || !peer.connected) return;
      for (const other of this.others(peer)) Y.applyUpdate(other.doc, update, NET);
    });
    this.t.after(() => {
      store.setOnline(false);
      awareness.destroy();
    });
    this.peers.push(peer);
    if (connect) {
      this.connect(peer);
      this.exchange(peer);
    }
    return peer;
  }

  /** The connection is there, but nothing has arrived yet. */
  connect(peer: Peer) {
    peer.connected = true;
    peer.store.setOnline(true);
  }

  /** Both sides send each other what is missing. */
  exchange(peer: Peer) {
    for (const other of this.others(peer)) {
      for (const [from, to] of [[peer, other], [other, peer]]) {
        from.awareness.setLocalState({ name: `P${from.id}` });
        applyAwarenessUpdate(to.awareness, encodeAwarenessUpdate(from.awareness, [from.id]), NET);
      }
      const missing = Y.encodeStateAsUpdate(peer.doc);
      Y.applyUpdate(peer.doc, Y.encodeStateAsUpdate(other.doc), NET);
      Y.applyUpdate(other.doc, missing, NET);
    }
  }

  /** The connection is lost, and both sides notice that the other went quiet. */
  cutOff(peer: Peer) {
    for (const other of this.others(peer)) {
      removeAwarenessStates(other.awareness, [peer.id], 'timeout');
      removeAwarenessStates(peer.awareness, [other.id], 'timeout');
    }
    peer.connected = false;
    peer.store.setOnline(false);
  }

  wait(ms: number) {
    // In small steps: one big tick would make every timer look late
    for (let left = ms; left > 0; left -= 100) this.t.mock.timers.tick(Math.min(100, left));
  }

  private others(peer: Peer) {
    return this.peers.filter((p) => p !== peer && p.connected);
  }
}

const drop = (p: Peer) => p.store.get()?.prompt.drop;

/** Devices that joined a while ago, with timed words just started. */
function dropping(t: TestContext, count: number) {
  const room = new Room(t);
  const peers = Array.from({ length: count }, (_, i) => room.add(i + 1));
  room.wait(SETTLE_MS);
  peers[0].store.set(PROMPT);
  return { room, peers };
}

test('new words arrive on time, dealt once for everyone', (t) => {
  const { room, peers } = dropping(t, 3);
  let changes = 0;
  peers[2].store.subscribe(() => (changes += 1));
  room.wait(DROP - 1);
  assert.deepEqual(peers.map(drop), ['a', 'a', 'a']);
  room.wait(1);
  const next = drop(peers[0]);
  assert.notEqual(next, 'a');
  assert.deepEqual(peers.map(drop), [next, next, next]);
  room.wait(DROP - 1);
  assert.equal(changes, 1);
  const { words, topic, wordCount } = peers[1].store.get()!.prompt;
  assert.equal(words.length, wordCount);
  assert.equal(topic, PROMPT.topic);
});

test('no words are dealt while paused or with timed words off', (t) => {
  const { room, peers } = dropping(t, 1);
  peers[0].store.set({ ...PROMPT, running: false });
  room.wait(DROP * 3);
  assert.equal(drop(peers[0]), 'a');
  peers[0].store.set({ ...PROMPT, dropSeconds: 0 });
  room.wait(DROP * 3);
  assert.equal(drop(peers[0]), 'a');
});

test('the next in line deals when the first one is asleep', (t) => {
  const { room, peers } = dropping(t, 3);
  // Still listed as present, but doing nothing
  peers[0].store.setOnline(false);
  room.wait(DROP + TAKEOVER_MS - 1);
  assert.equal(drop(peers[1]), 'a');
  room.wait(1);
  assert.notEqual(drop(peers[1]), 'a');
  assert.equal(drop(peers[2]), drop(peers[1]));
});

test('a newcomer with a wrong clock does not cut the countdown short', (t) => {
  for (const skew of [900_000, -900_000]) {
    const { room, peers } = dropping(t, 2);
    room.wait(4_000);
    // First in line, so nothing but its own judgement holds it back
    const late = room.add(0, { skew });
    room.wait(DROP - 4_000 - 1);
    assert.deepEqual([...peers, late].map(drop), ['a', 'a', 'a']);
    // The others still deal on time, each waiting for the ones before them
    room.wait(1 + TAKEOVER_MS);
    assert.notEqual(drop(late), 'a');
    assert.equal(drop(peers[0]), drop(late));
    room.peers.forEach((p) => p.store.setOnline(false));
    t.mock.timers.reset();
  }
});

test('a newcomer left alone deals words at most one countdown late', (t) => {
  const { room, peers } = dropping(t, 1);
  room.wait(6_000);
  const late = room.add(2, { skew: 900_000 });
  room.cutOff(peers[0]);
  room.wait(DROP - 1);
  assert.equal(drop(late), 'a');
  room.wait(1);
  assert.notEqual(drop(late), 'a');
});

test('a device that lost its connection deals nothing, and takes over the words it missed', (t) => {
  const { room, peers } = dropping(t, 2);
  const [a, b] = peers;
  room.cutOff(a);
  room.wait(DROP * 2 + 5_000);
  assert.equal(drop(a), 'a');
  const current = drop(b);
  assert.notEqual(current, 'a');

  // Connected again, but the others' words take a while to arrive
  room.connect(a);
  room.wait(SETTLE_MS - 1);
  assert.equal(drop(a), 'a');
  room.exchange(a);
  assert.equal(drop(a), current);
  assert.equal(drop(b), current);
});

test('a device that reconnects to an empty pad carries on', (t) => {
  const { room, peers } = dropping(t, 1);
  room.cutOff(peers[0]);
  room.wait(DROP * 2);
  room.connect(peers[0]);
  room.wait(SETTLE_MS);
  assert.notEqual(drop(peers[0]), 'a');
});

test('a device that wakes up late waits to hear from the others', (t) => {
  const { room, peers } = dropping(t, 1);
  // Everything stood still, so the timer fires long after it was due
  t.mock.timers.setTime(Date.now() + DROP * 5);
  t.mock.timers.tick(0);
  assert.equal(drop(peers[0]), 'a');
  room.wait(SETTLE_MS - 1);
  assert.equal(drop(peers[0]), 'a');
  room.wait(1);
  assert.notEqual(drop(peers[0]), 'a');
});

test('the first prompt is offered once, by the first in line', (t) => {
  const room = new Room(t);
  const [a, b] = [room.add(1), room.add(2)];
  a.store.offerFirst(() => ({ ...PROMPT, topic: 'From A', running: false }));
  b.store.offerFirst(() => ({ ...PROMPT, topic: 'From B', running: false }));
  room.wait(SETTLE_MS - 1);
  assert.equal(b.store.get(), null);
  room.wait(1 + TAKEOVER_MS * 2);
  assert.equal(a.store.get()?.prompt.topic, 'From A');
  assert.equal(b.store.get()?.prompt.topic, 'From A');
});

test("a newcomer on a slow connection does not replace the group's words", (t) => {
  const { room, peers } = dropping(t, 1);
  const late = room.add(0, { connect: false });
  late.store.offerFirst(() => ({ ...PROMPT, topic: 'Mine', drop: 'mine' }));
  room.wait(20_000);
  assert.equal(late.store.get(), null);
  room.connect(late);
  room.wait(SETTLE_MS - 1);
  assert.equal(late.store.get(), null);
  room.exchange(late);
  room.wait(SETTLE_MS);
  assert.equal(late.store.get()?.prompt.topic, PROMPT.topic);
  assert.equal(peers[0].store.get()?.prompt.topic, PROMPT.topic);
});

test('an offer that was taken back is not shared, and leaving stops the timer', (t) => {
  const room = new Room(t);
  const a = room.add(1);
  a.store.offerFirst(() => PROMPT)();
  room.wait(SETTLE_MS * 3);
  assert.equal(a.store.get(), null);
  a.store.set(PROMPT);
  a.store.setOnline(false);
  room.wait(DROP * 3);
  assert.equal(drop(a), 'a');
});
