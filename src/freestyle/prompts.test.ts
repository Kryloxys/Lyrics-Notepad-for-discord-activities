import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHALLENGE_WORDS,
  TOPICS,
  formatPrompt,
  pickDistinct,
  pickTopic,
  pickWords,
  readFreestyleSettings,
  wordsForPool,
  writeFreestyleSettings,
} from './prompts';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

test('picks the requested number of distinct words', () => {
  const words = pickWords('everyday', 5, seeded(3));
  assert.equal(words.length, 5);
  assert.equal(new Set(words).size, 5);
});

test('avoids the previous words when it can', () => {
  const rng = seeded(7);
  const first = pickWords('mixed', 5, rng);
  for (let i = 0; i < 20; i++) {
    const next = pickWords('mixed', 5, rng, first);
    assert.ok(next.every((w) => !first.includes(w)));
  }
});

test('falls back to the full list when too few are left', () => {
  assert.deepEqual(pickDistinct(['a', 'b'], 2, seeded(2), ['a']).sort(), ['a', 'b']);
  assert.equal(pickDistinct(['a'], 3, seeded(2)).length, 1);
});

test('challenge pool only has challenge words, pools have no duplicates', () => {
  const challenge = wordsForPool('challenge');
  assert.ok(challenge.every((w) => CHALLENGE_WORDS.includes(w)));
  for (const pool of ['everyday', 'challenge', 'mixed'] as const) {
    const list = wordsForPool(pool);
    assert.equal(new Set(list).size, list.length);
  }
});

test('new topic differs from the current one', () => {
  const rng = seeded(11);
  for (let i = 0; i < 30; i++) {
    const t = TOPICS[i % TOPICS.length];
    assert.notEqual(pickTopic(rng, t), t);
  }
});

test('formats a prompt for chat', () => {
  assert.equal(formatPrompt('Your crew', ['gold', 'storm']), '🎤 Topic: Your crew\n🔤 Words: gold, storm');
  assert.equal(formatPrompt(null, ['gold']), '🔤 Words: gold');
  assert.equal(formatPrompt('Summer nights', []), '🎤 Topic: Summer nights');
});

test('settings round-trip and reject bad values', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  writeFreestyleSettings({ pool: 'challenge', wordCount: 5, dropSeconds: 10 }, storage);
  assert.deepEqual(readFreestyleSettings(storage), { pool: 'challenge', wordCount: 5, dropSeconds: 10 });
  store.set('cadence.freestyle', JSON.stringify({ pool: 'x', wordCount: 99, dropSeconds: 7 }));
  assert.deepEqual(readFreestyleSettings(storage), { pool: 'everyday', wordCount: 3, dropSeconds: 0 });
  store.set('cadence.freestyle', '{bad');
  assert.deepEqual(readFreestyleSettings(storage), { pool: 'everyday', wordCount: 3, dropSeconds: 0 });
});
