import test from 'node:test';
import assert from 'node:assert/strict';
import { clampDb, dbToGain, formatDb, readBeatMix, writeBeatMix } from './beatGain';

test('gain conversions and labels', () => {
  assert.equal(dbToGain(0), 1);
  assert.ok(Math.abs(dbToGain(6) - 1.995) < 0.01);
  assert.ok(Math.abs(dbToGain(-6) - 0.501) < 0.01);
  assert.equal(clampDb(40), 12);
  assert.equal(clampDb(-40), -12);
  assert.equal(clampDb(NaN), 0);
  assert.equal(formatDb(0), '0 dB');
  assert.equal(formatDb(4), '+4 dB');
  assert.equal(formatDb(-3), '−3 dB');
});

test('beat mix is remembered and bad values fall back', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.deepEqual(readBeatMix(storage), { volume: 0.85, gainDb: 0 });
  writeBeatMix({ volume: 0.5, gainDb: 6 }, storage);
  assert.deepEqual(readBeatMix(storage), { volume: 0.5, gainDb: 6 });
  store.set('cadence.beatMix', '{"volume":7,"gainDb":99}');
  assert.deepEqual(readBeatMix(storage), { volume: 0.85, gainDb: 12 });
});
