import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import type { FreestylePrompt } from '../freestyle/prompts';
import { SharedPromptStore, parsePrompt } from './sharedPrompt';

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

test('people take turns in a fixed order', (t) => {
  const a = person();
  t.after(() => a.awareness.destroy());
  assert.equal(a.store.turn(), 0);
  a.awareness.states.set(-1, {});
  assert.equal(a.store.turn(), 1);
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
