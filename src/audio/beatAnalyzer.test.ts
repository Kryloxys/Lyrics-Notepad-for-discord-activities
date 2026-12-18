import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAudioPcm } from './beatAnalyzer';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function synthTrack(options: {
  bpm: number;
  durationSec: number;
  sampleRate?: number;
  chordMidis: number[];
}): { samples: Float32Array; sampleRate: number } {
  const sampleRate = options.sampleRate ?? 22050;
  const totalSamples = Math.floor(sampleRate * options.durationSec);
  const samples = new Float32Array(totalSamples);

  const beatInterval = 60 / options.bpm;
  const beatCount = Math.floor(options.durationSec / beatInterval);

  // Add kick/transient pulses every beat
  for (let b = 0; b < beatCount; b++) {
    const startSample = Math.floor(b * beatInterval * sampleRate);
    const pulseLen = Math.floor(sampleRate * 0.14);
    for (let i = 0; i < pulseLen && startSample + i < totalSamples; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 28);
      const kickFreq = 110 * Math.exp(-t * 14) + 48;
      samples[startSample + i] += 0.65 * env * Math.sin(2 * Math.PI * kickFreq * t);
    }
  }

  // Add harmonic chord tones
  const chordFreqs = options.chordMidis.map(midiToFreq);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    let chordSum = 0;
    for (const f of chordFreqs) {
      chordSum += Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t);
    }
    samples[i] += (0.25 / Math.max(1, chordFreqs.length)) * chordSum;
  }

  return { samples, sampleRate };
}

test('detects 92 BPM and C Minor on synthetic beat', () => {
  // C4 (60), Eb4 (63), G4 (67) + tonic bass C3 (48)
  const { samples, sampleRate } = synthTrack({
    bpm: 92,
    durationSec: 10,
    chordMidis: [48, 60, 63, 67, 72],
  });

  const result = analyzeAudioPcm(samples, sampleRate);
  assert.ok(result.bpm !== null, 'Expected BPM to be detected');
  assert.ok(
    Math.abs(result.bpm - 92) <= 1,
    `Expected ~92 BPM, got ${result.bpm}`
  );
  assert.equal(result.key, 'C Minor');
});

test('detects 124 BPM and F# Major on synthetic beat', () => {
  // F#3 (54), A#3 (58), C#4 (61), F#4 (66), plus dominant C#5 (73)
  const { samples, sampleRate } = synthTrack({
    bpm: 124,
    durationSec: 10,
    chordMidis: [54, 58, 61, 66, 73],
  });

  const result = analyzeAudioPcm(samples, sampleRate);
  assert.ok(result.bpm !== null, 'Expected BPM to be detected');
  assert.ok(
    Math.abs(result.bpm - 124) <= 1,
    `Expected ~124 BPM, got ${result.bpm}`
  );
  assert.equal(result.key, 'F# Major');
});

test('returns null BPM and key for silent buffer', () => {
  const silent = new Float32Array(22050 * 4);
  const result = analyzeAudioPcm(silent, 22050);
  assert.equal(result.bpm, null);
  assert.equal(result.key, null);
});
