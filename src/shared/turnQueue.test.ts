import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import { TAKEOVER_MS } from './sharedPrompt';
import { MAX_LINE, SETTLE_MS, TurnQueueStore, comingUp, parseTurn } from './turnQueue';

const NET = 'net';
const TURN = 60_000;

interface Peer {
  id: number;
  doc: Y.Doc;
  awareness: Awareness;
  queue: TurnQueueStore;
  connected: boolean;
}

/** Devices on one pad. Messages arrive at once unless a device is cut off. */
class Room {
  readonly peers: Peer[] = [];

  constructor(private readonly t: TestContext) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  }

  /** `skew` is how far this device's clock is wrong, in ms. */
  add(id: number, { skew = 0 } = {}): Peer {
    const doc = new Y.Doc();
    doc.clientID = id;
    const awareness = new Awareness(doc);
    const queue = new TurnQueueStore(doc, awareness, () => Date.now() + skew);
    const peer: Peer = { id, doc, awareness, queue, connected: false };
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === NET || !peer.connected) return;
      for (const other of this.others(peer)) Y.applyUpdate(other.doc, update, NET);
    });
    this.t.after(() => {
      queue.setOnline(false);
      awareness.destroy();
    });
    this.peers.push(peer);
    this.connect(peer);
    return peer;
  }

  connect(peer: Peer) {
    peer.connected = true;
    peer.queue.setOnline(true);
    for (const other of this.others(peer)) {
      this.meet(peer, other);
      const missing = Y.encodeStateAsUpdate(peer.doc);
      Y.applyUpdate(peer.doc, Y.encodeStateAsUpdate(other.doc), NET);
      Y.applyUpdate(other.doc, missing, NET);
    }
  }

  meet(a: Peer, b: Peer) {
    for (const [from, to] of [[a, b], [b, a]]) {
      from.awareness.setLocalState({ name: `P${from.id}` });
      applyAwarenessUpdate(to.awareness, encodeAwarenessUpdate(from.awareness, [from.id]), NET);
    }
  }

  /** The connection is lost, and both sides notice that the other went quiet. */
  cutOff(peer: Peer) {
    for (const other of this.others(peer)) {
      removeAwarenessStates(other.awareness, [peer.id], 'timeout');
      removeAwarenessStates(peer.awareness, [other.id], 'timeout');
    }
    peer.connected = false;
    peer.queue.setOnline(false);
  }

  /** Pressing "Back to my pad". */
  exit(peer: Peer) {
    peer.queue.leave();
    this.cutOff(peer);
  }

  wait(ms: number) {
    // In small steps: one big tick would make every timer look late
    for (let left = ms; left > 0; left -= 100) this.t.mock.timers.tick(Math.min(100, left));
  }

  private others(peer: Peer) {
    return this.peers.filter((p) => p !== peer && p.connected);
  }
}

const rapper = (p: Peer) => (p.queue.get().running ? p.queue.get().turn?.id : null);
const skip = (p: Peer) => p.queue.advance(p.queue.get().turn!.n);
const upcoming = (p: Peer) => comingUp(p.queue.get(), (id) => p.awareness.getStates().has(id));
const sync = (from: Y.Doc, to: Y.Doc) => Y.applyUpdate(to, Y.encodeStateAsUpdate(from), NET);

function lineUp(t: TestContext, count = 3) {
  const room = new Room(t);
  const peers = Array.from({ length: count }, (_, i) => room.add(i + 1));
  peers.forEach((p) => p.queue.join());
  return { room, peers };
}

/** Everyone agrees on who is rapping. */
function assertRapper(peers: Peer[], id: number | null) {
  assert.deepEqual(peers.map(rapper), peers.map(() => id));
}

test('people line up in the order they joined, once each', (t) => {
  const { peers } = lineUp(t);
  peers[0].queue.join();
  for (const p of peers) assert.deepEqual(p.queue.get().line, [1, 2, 3]);
  peers[1].queue.leave();
  for (const p of peers) assert.deepEqual(p.queue.get().line, [1, 3]);
  peers[1].queue.join();
  for (const p of peers) assert.deepEqual(p.queue.get().line, [1, 3, 2]);
});

test('two people joining at the same moment both get in, in the same order', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const [a, b] = [1, 2].map((id) => {
    const doc = new Y.Doc();
    doc.clientID = id;
    const awareness = new Awareness(doc);
    t.after(() => awareness.destroy());
    return { doc, queue: new TurnQueueStore(doc, awareness) };
  });
  a.queue.join();
  b.queue.join();
  sync(a.doc, b.doc);
  sync(b.doc, a.doc);
  assert.equal(a.queue.get().line.length, 2);
  assert.deepEqual(a.queue.get().line, b.queue.get().line);
});

test('nothing starts with an empty line', (t) => {
  const { peers } = lineUp(t, 1);
  peers[0].queue.leave();
  peers[0].queue.start();
  assertRapper(peers, null);
});

test('turns end on time and go round the line', (t) => {
  const { room, peers } = lineUp(t);
  peers[2].queue.start();
  assertRapper(peers, 1);
  assert.deepEqual(upcoming(peers[0]), [2, 3]);
  room.wait(TURN - 1);
  assertRapper(peers, 1);
  room.wait(1);
  assertRapper(peers, 2);
  assert.deepEqual(upcoming(peers[0]), [3, 1]);
  room.wait(TURN);
  assertRapper(peers, 3);
  room.wait(TURN);
  assertRapper(peers, 1);
  assert.equal(peers[0].queue.get().turn?.n, 3);
});

test('one person alone keeps getting turns', (t) => {
  const { room, peers } = lineUp(t, 1);
  peers[0].queue.start();
  const { n } = peers[0].queue.get().turn!;
  room.wait(TURN);
  assertRapper(peers, 1);
  assert.equal(peers[0].queue.get().turn?.n, n + 1);
  assert.equal(peers[0].queue.get().startedAt, Date.now());
});

test('no messages are sent while a turn is running', (t) => {
  const { room, peers } = lineUp(t);
  peers[0].queue.start();
  let updates = 0;
  peers.forEach((p) => p.doc.on('update', () => (updates += 1)));
  room.wait(TURN - 1);
  assert.equal(updates, 0);
});

test('a new turn length applies from the next turn', (t) => {
  const { room, peers } = lineUp(t);
  peers[0].queue.start();
  peers[1].queue.setSeconds(30);
  assert.equal(peers[2].queue.get().seconds, 30);
  assert.equal(peers[2].queue.get().turn?.seconds, 60);
  room.wait(30_000);
  assertRapper(peers, 1);
  room.wait(30_000);
  assertRapper(peers, 2);
  room.wait(30_000);
  assertRapper(peers, 3);
});

test('skipping gives the next person a full turn', (t) => {
  const { room, peers } = lineUp(t);
  peers[0].queue.start();
  room.wait(50_000);
  skip(peers[2]);
  assertRapper(peers, 2);
  room.wait(TURN - 1);
  assertRapper(peers, 2);
  room.wait(1);
  assertRapper(peers, 3);
});

test('stopping holds the turn, and starting gives that person a full one', (t) => {
  const { room, peers } = lineUp(t);
  peers[0].queue.start();
  skip(peers[0]);
  room.wait(40_000);
  peers[2].queue.stop();
  assertRapper(peers, null);
  room.wait(TURN * 5);
  assertRapper(peers, null);
  assert.deepEqual(upcoming(peers[0]), [2, 3, 1]);
  peers[0].queue.start();
  assertRapper(peers, 2);
  room.wait(TURN - 1);
  assertRapper(peers, 2);
  room.wait(1);
  assertRapper(peers, 3);
});

test('leaving the line mid-turn passes the turn on', (t) => {
  const { room, peers } = lineUp(t);
  peers[0].queue.start();
  skip(peers[0]);
  peers[1].queue.leave();
  assertRapper(peers, 3);
  room.wait(TURN);
  assertRapper(peers, 1);
  peers[2].queue.leave();
  assertRapper(peers, 1);
  peers[0].queue.leave();
  assertRapper(peers, null);
  assert.deepEqual(peers[1].queue.get().line, []);
});

test('leaving while stopped keeps the place in the line', (t) => {
  const { peers } = lineUp(t);
  peers[0].queue.start();
  skip(peers[0]);
  peers[0].queue.stop();
  peers[1].queue.leave();
  assertRapper(peers, null);
  peers[0].queue.start();
  assertRapper(peers, 3);
});

test('going back to your own pad mid-turn passes the turn on', (t) => {
  const { room, peers } = lineUp(t);
  peers[0].queue.start();
  room.exit(peers[0]);
  assertRapper([peers[1], peers[2]], 2);
  assert.deepEqual(peers[1].queue.get().line, [2, 3]);
});

test('people who drop out are skipped, and keep their place if they return', (t) => {
  const { room, peers } = lineUp(t);
  const [a, b, c] = peers;
  a.queue.start();
  room.cutOff(b);
  room.wait(TURN);
  assertRapper([a, c], 3);
  room.connect(b);
  assert.deepEqual(b.queue.get().line, [1, 2, 3]);
  room.wait(TURN);
  assertRapper(peers, 1);
  room.wait(TURN);
  assertRapper(peers, 2);
});

test('the turn moves on when the rapper drops out, and stops if nobody is left', (t) => {
  const { room, peers } = lineUp(t, 2);
  const watcher = room.add(3);
  peers[0].queue.start();
  room.wait(20_000);
  room.cutOff(peers[0]);
  room.wait(TAKEOVER_MS);
  assertRapper([peers[1], watcher], 2);
  room.cutOff(peers[1]);
  room.wait(TAKEOVER_MS);
  assertRapper([watcher], null);
  assert.deepEqual(watcher.queue.get().line, [1, 2]);
});

test('someone else ends the turn if the rapper’s device does not', (t) => {
  const { room, peers } = lineUp(t);
  peers[0].queue.start();
  // Still listed as present, but its timers have stopped
  peers[0].queue.setOnline(false);
  room.wait(TURN + TAKEOVER_MS - 1);
  assertRapper(peers, 1);
  room.wait(1);
  assertRapper(peers, 2);
  assert.equal(peers[1].queue.get().turn?.n, 1);
});

test('a device that is cut off does not take turns by itself', (t) => {
  const { room, peers } = lineUp(t);
  const [a, b, c] = peers;
  a.queue.start();
  room.cutOff(c);
  room.wait(TURN * 4);
  assert.equal(c.queue.get().turn?.n, 0);
  const { n } = a.queue.get().turn!;
  assert.equal(n, 4);
  room.connect(c);
  room.wait(SETTLE_MS);
  assert.deepEqual([a, b, c].map((p) => p.queue.get().turn?.n), [n, n, n]);
});

test('a rapper back online just as their turn ends hears what they missed first', (t) => {
  const { room, peers } = lineUp(t, 2);
  const [a, b] = peers;
  a.queue.start();
  room.wait(10_000);
  a.connected = false;
  a.queue.setOnline(false);
  skip(b);
  room.wait(TURN - 9_000);
  // Both the browser and the connection report being back, before any news arrives
  a.queue.setOnline(true);
  a.queue.setOnline(true);
  room.wait(SETTLE_MS - 1);
  assert.equal(a.queue.get().turn?.n, 0);
  sync(b.doc, a.doc);
  a.connected = true;
  room.wait(SETTLE_MS);
  assertRapper(peers, 2);
  assert.deepEqual(peers.map((p) => p.queue.get().turn?.n), [1, 1]);
});

test('a device waking from sleep waits to hear from the others first', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  let slept = 0;
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  t.after(() => awareness.destroy());
  const queue = new TurnQueueStore(doc, awareness, () => Date.now() + slept);
  queue.setOnline(true);
  queue.join();
  queue.start();
  slept = 600_000;
  t.mock.timers.tick(TURN);
  assert.equal(queue.get().turn?.n, 0);
  t.mock.timers.tick(SETTLE_MS);
  assert.equal(queue.get().turn?.n, 1);
  queue.setOnline(false);
});

test('ending the same turn twice counts once', (t) => {
  const { peers } = lineUp(t);
  peers[0].queue.start();
  const { n } = peers[0].queue.get().turn!;
  peers[0].queue.advance(n);
  peers[1].queue.advance(n);
  assertRapper(peers, 2);
});

test('two devices ending a turn at the same moment agree on one next rapper', (t) => {
  const { room, peers } = lineUp(t);
  const [a, b] = peers;
  a.queue.start();
  // Neither hears the other until both have acted
  a.connected = b.connected = false;
  skip(a);
  skip(b);
  a.connected = b.connected = true;
  room.wait(100);
  const { startedAt } = a.queue.get();
  sync(a.doc, b.doc);
  sync(b.doc, a.doc);
  assertRapper([a, b], 2);
  assert.deepEqual(a.queue.get().turn, b.queue.get().turn);
  assert.equal(a.queue.get().turn?.n, 1);
  assert.equal(a.queue.get().startedAt, startedAt);
});

test('pressing Stop just as a turn ends still stops', (t) => {
  const { peers } = lineUp(t, 2);
  const [a, b] = peers;
  a.queue.start();
  a.connected = b.connected = false;
  skip(a);
  b.queue.stop();
  sync(a.doc, b.doc);
  sync(b.doc, a.doc);
  assertRapper(peers, null);
  assert.deepEqual(upcoming(a), upcoming(b));
});

test('the turn moves on if it lands on someone who was just leaving', (t) => {
  const { room, peers } = lineUp(t);
  const [a, b, c] = peers;
  a.queue.start();
  a.connected = b.connected = false;
  skip(a);
  b.queue.leave();
  a.connected = b.connected = true;
  for (const from of peers) for (const to of peers) if (from !== to) sync(from.doc, to.doc);
  room.wait(SETTLE_MS + TAKEOVER_MS);
  assert.ok(rapper(a) === 1 || rapper(a) === 3);
  assertRapper([b, c], rapper(a)!);
});

test('joining late picks up the countdown partway, whatever the clocks say', (t) => {
  const { room, peers } = lineUp(t, 2);
  peers[0].queue.start();
  room.wait(20_000);
  const elapsed = (id: number, skew: number) =>
    Date.now() + skew - room.add(id, { skew }).queue.get().startedAt;
  assert.equal(elapsed(10, 0), 20_000);
  assert.equal(elapsed(11, 900_000), TURN);
  assert.equal(elapsed(12, -900_000), 0);
  // A wrong clock must not cut the turn short for everyone
  room.wait(TURN - 20_000 - 1);
  assertRapper(room.peers, 1);
  room.wait(1);
  assertRapper(room.peers, 2);
});

test('people already on the pad count from when the turn arrives', (t) => {
  const room = new Room(t);
  const a = room.add(1);
  const b = room.add(2, { skew: 900_000 });
  a.queue.join();
  a.queue.start();
  assert.equal(b.queue.get().startedAt, Date.now() + 900_000);
});

test('a late joiner does not skip a rapper it has not heard from yet', (t) => {
  const { room, peers } = lineUp(t, 1);
  peers[0].queue.start();
  room.wait(10_000);
  const late = new Y.Doc();
  const awareness = new Awareness(late);
  const queue = new TurnQueueStore(late, awareness);
  t.after(() => awareness.destroy());
  queue.setOnline(true);
  sync(peers[0].doc, late);
  t.mock.timers.tick(SETTLE_MS * 2);
  assert.equal(queue.get().running, true);
  assert.equal(queue.get().turn?.id, 1);
  queue.setOnline(false);
});

test('listeners are told about changes until they unsubscribe', (t) => {
  const { peers } = lineUp(t, 2);
  let calls = 0;
  const unsubscribe = peers[1].queue.subscribe(() => (calls += 1));
  const before = peers[1].queue.get();
  peers[0].queue.setSeconds(90);
  assert.equal(calls, 1);
  assert.notEqual(peers[1].queue.get(), before);
  unsubscribe();
  peers[0].queue.setSeconds(30);
  assert.equal(calls, 1);
});

test('damaged or hostile turns are cleaned or ignored', () => {
  assert.equal(parseTurn(null), null);
  assert.equal(parseTurn('turn'), null);
  assert.equal(parseTurn({ n: 1.5, id: 1, seconds: 60 }), null);
  assert.equal(parseTurn({ n: Number.MAX_SAFE_INTEGER, id: 1, seconds: 60 }), null);
  assert.equal(parseTurn({ n: 1, id: '1', seconds: 60 }), null);
  assert.equal(parseTurn({ n: 1, id: -1, seconds: 60 }), null);
  assert.equal(parseTurn({ n: 1, id: Infinity, seconds: 60 }), null);
  for (const seconds of [0.001, 1e9, '30', undefined]) {
    assert.deepEqual(parseTurn({ n: 1, id: 1, seconds, extra: 'x' }), { n: 1, id: 1, seconds: 60 });
  }
});

test('junk in the shared document does not break the queue', (t) => {
  const { room, peers } = lineUp(t, 2);
  const [a, b] = peers;
  const map = a.doc.getMap('turn-queue');
  const list = a.doc.getArray('turn-line');
  list.insert(0, ['x', null, 2.5, -4, { id: 1 }, 2, 2]);
  map.set('seconds', 0);
  map.set('running', 'yes');
  map.set('turn', { n: 'x', id: {}, at: NaN });
  assert.deepEqual(b.queue.get().line, [2, 1]);
  assert.equal(b.queue.get().seconds, 60);
  assert.equal(b.queue.get().running, false);

  // The highest turn number wraps round instead of getting stuck
  map.set('turn', { n: 2 ** 31 - 1, id: 1, seconds: 60, at: 'soon' });
  map.set('running', true);
  skip(b);
  assertRapper(peers, 2);
  assert.equal(b.queue.get().turn?.n, 0);

  // A turn given to someone who is not in the line moves on
  map.set('turn', { n: 5, id: 999, seconds: 90, at: 0 });
  room.wait(SETTLE_MS + TAKEOVER_MS);
  assertRapper(peers, 2);
  b.queue.leave();
  assert.deepEqual(a.queue.get().line, [1]);
});

test('a line stuffed with strangers is capped, and people can still join', (t) => {
  const room = new Room(t);
  const [a, b] = [room.add(1), room.add(2)];
  a.queue.join();
  a.doc.getArray('turn-line').insert(1, Array.from({ length: 500 }, (_, i) => 1000 + i));
  assert.equal(b.queue.get().line.length, MAX_LINE);
  b.queue.join();
  assert.deepEqual(a.queue.get().line, [1, 2]);
});
