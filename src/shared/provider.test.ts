import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { SharedPadProvider, type ProviderOptions, type Transport } from './provider';

type Handlers = Parameters<Transport['open']>[0];

/** A room whose messages can be lost, repeated or delivered late. */
class FakeNetwork {
  readonly members = new Map<object, Handlers>();
  mangle: (deliver: () => void) => void = (deliver) => deliver();
  sent = 0;
  largest = 0;

  join(options: ProviderOptions = {}) {
    const doc = new Y.Doc();
    const key = {};
    let handlers: Handlers | null = null;
    const connect = () => {
      this.members.set(key, handlers!);
      handlers!.onOpen();
    };
    const provider = new SharedPadProvider(
      doc,
      {
        open: (h) => void (handlers = h),
        send: (message) => {
          if (!this.members.has(key)) return;
          const wire = JSON.stringify(message);
          this.sent += 1;
          this.largest = Math.max(this.largest, wire.length);
          for (const [other, h] of this.members) {
            if (other === key) continue;
            this.mangle(() => {
              if (this.members.has(other)) h.onMessage(JSON.parse(wire));
            });
          }
        },
        close: () => void this.members.delete(key),
      },
      () => {},
      { sendInterval: 0, syncInterval: 40, ...options }
    );
    connect();
    return {
      doc,
      provider,
      text: doc.getText('lyrics'),
      connect,
      drop: () => {
        this.members.delete(key);
        handlers!.onClose();
      },
      receive: (message: unknown) => handlers!.onMessage(message),
    };
  }
}

async function until(check: () => boolean, ms = 5000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) assert.fail('devices did not agree in time');
    await new Promise((r) => setTimeout(r, 5));
  }
}

const agree = (...peers: Array<{ text: Y.Text }>) =>
  peers.every((p) => p.text.toString() === peers[0].text.toString());

test('simultaneous edits and emoji end up the same for everyone', async () => {
  const net = new FakeNetwork();
  const [a, b, c] = [net.join(), net.join(), net.join()];
  a.text.insert(0, 'fire 🔥 bars');
  b.text.insert(0, 'line two\n');
  c.text.insert(0, 'naïve ');
  await until(() => agree(a, b, c) && a.text.length === 27);
  for (const part of ['fire 🔥 bars', 'line two\n', 'naïve ']) {
    assert.ok(a.text.toString().includes(part));
  }
  [a, b, c].forEach((p) => p.provider.destroy());
});

test('someone joining late gets the lyrics without waiting for a repair', async () => {
  const net = new FakeNetwork();
  const a = net.join({ syncInterval: 60_000 });
  a.text.insert(0, 'already here');
  const b = net.join({ syncInterval: 60_000 });
  await until(() => b.text.toString() === 'already here');
  [a, b].forEach((p) => p.provider.destroy());
});

test('lost, repeated and reordered messages are repaired', async () => {
  const net = new FakeNetwork();
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  net.mangle = (deliver) => {
    if (random() < 0.35) return;
    setTimeout(deliver, random() * 25);
    if (random() < 0.3) setTimeout(deliver, random() * 40);
  };
  const peers = [net.join(), net.join(), net.join()];
  for (let i = 0; i < 60; i++) {
    const { text } = peers[i % 3];
    if (random() < 0.3 && text.length > 3) text.delete(Math.floor(random() * (text.length - 2)), 2);
    else text.insert(Math.floor(random() * (text.length + 1)), `w${i} `);
    await new Promise((r) => setTimeout(r, 2));
  }
  net.mangle = (deliver) => deliver();
  await until(() => agree(...peers) && peers[0].text.length > 0);
  peers.forEach((p) => p.provider.destroy());
});

test('a lost deletion is noticed', async () => {
  const net = new FakeNetwork();
  const [a, b] = [net.join(), net.join()];
  a.text.insert(0, 'keep remove');
  await until(() => agree(a, b));
  net.mangle = () => {};
  a.text.delete(4, 7);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(b.text.toString(), 'keep remove');
  net.mangle = (deliver) => deliver();
  await until(() => b.text.toString() === 'keep');
  [a, b].forEach((p) => p.provider.destroy());
});

test('edits made while disconnected are merged both ways on reconnecting', async () => {
  const net = new FakeNetwork();
  const quiet = { syncInterval: 60_000 };
  const [a, b] = [net.join(quiet), net.join(quiet)];
  a.text.insert(0, 'verse');
  await until(() => agree(a, b));
  b.drop();
  b.text.insert(5, ' from B');
  a.text.insert(0, 'A says ');
  await new Promise((r) => setTimeout(r, 15));
  b.connect();
  await until(() => agree(a, b));
  assert.equal(a.text.toString(), 'A says verse from B');
  [a, b].forEach((p) => p.provider.destroy());
});

test('large lyrics are split below the message limit', async () => {
  const net = new FakeNetwork();
  const a = net.join();
  const lyrics = 'every day I write another line 🎤\n'.repeat(12_000);
  a.text.insert(0, lyrics);
  const b = net.join();
  await until(() => b.text.toString() === lyrics);
  assert.ok(net.largest < 250_000, `largest message was ${net.largest}`);
  [a, b].forEach((p) => p.provider.destroy());
});

test('leaving is announced, and nothing is sent afterwards', async () => {
  const net = new FakeNetwork();
  const [a, b] = [net.join(), net.join()];
  a.provider.awareness.setLocalStateField('name', 'Ann');
  await until(() => b.provider.awareness.getStates().get(a.doc.clientID)?.name === 'Ann');
  a.provider.destroy();
  await until(() => !b.provider.awareness.getStates().has(a.doc.clientID));
  const { sent } = net;
  a.text.insert(0, 'private');
  assert.equal(net.sent, sent);
  assert.equal(b.text.toString(), '');
  b.provider.destroy();
});

test('an idle room only sends its regular checks', async () => {
  const net = new FakeNetwork();
  const [a, b] = [net.join(), net.join()];
  a.text.insert(0, 'hi there');
  a.text.delete(0, 3);
  await until(() => agree(a, b));
  await new Promise((r) => setTimeout(r, 60));
  const before = net.sent;
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(net.sent - before <= 14, `sent ${net.sent - before}`);
  [a, b].forEach((p) => p.provider.destroy());
});

test('damaged messages are ignored', () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const a = new FakeNetwork().join();
    a.text.insert(0, 'safe');
    const bad = [null, 5, 'x', {}, { t: 'sync', from: 1, have: '!!' }, { t: 'data', from: 1, text: 'AAECAw==', parts: 1 },
      { t: 'data', from: 1, id: 1, part: 9, parts: 2, text: 'AA' }, { t: 'data', from: 1, id: 1, part: 0, parts: 1e9, text: 'AA' },
      { t: 'data', from: 1, cursor: '////' }];
    for (const message of bad) a.receive(message);
    assert.equal(a.text.toString(), 'safe');
    a.provider.destroy();
  } finally {
    console.warn = warn;
  }
});

test('catching up brings back what was lost while the network was down', async () => {
  const net = new FakeNetwork();
  // No repair checks, so only catching up can help
  const [a, b] = [net.join({ syncInterval: 60_000 }), net.join({ syncInterval: 60_000 })];
  net.mangle = () => {};
  a.text.insert(0, 'from a ');
  b.text.insert(0, 'from b ');
  await new Promise((r) => setTimeout(r, 30));
  net.mangle = (deliver) => deliver();
  assert.equal(b.text.toString(), 'from b ');
  a.provider.catchUp();
  await until(() => agree(a, b) && a.text.length === 14);
  a.provider.destroy();
  b.provider.destroy();
});
