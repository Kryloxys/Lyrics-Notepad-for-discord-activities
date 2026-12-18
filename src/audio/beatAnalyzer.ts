export interface BeatAnalysisResult {
  bpm: number | null;
  bpmConfidence: number;
  key: string | null;
  keyRoot: string | null;
  keyMode: 'Major' | 'Minor' | null;
  keyConfidence: number;
  durationSeconds: number;
}

const MAJOR_NAMES = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

const MINOR_NAMES = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'Bb',
  'B',
];

// Krumhansl-Schmuckler tonal pitch-class profiles
const MAJOR_PROFILE = [
  6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
];
const MINOR_PROFILE = [
  6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17,
];

function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angleStep = (-2 * Math.PI) / len;
    const wCosStep = Math.cos(angleStep);
    const wSinStep = Math.sin(angleStep);

    for (let start = 0; start < n; start += len) {
      let wCos = 1;
      let wSin = 0;
      for (let k = 0; k < half; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const tre = wCos * re[oddIdx] - wSin * im[oddIdx];
        const tim = wCos * im[oddIdx] + wSin * re[oddIdx];
        re[oddIdx] = re[evenIdx] - tre;
        im[oddIdx] = im[evenIdx] - tim;
        re[evenIdx] += tre;
        im[evenIdx] += tim;

        const nextCos = wCos * wCosStep - wSin * wSinStep;
        wSin = wCos * wSinStep + wSin * wCosStep;
        wCos = nextCos;
      }
    }
  }
}

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = a.length;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;

  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  return den > 1e-12 ? num / den : 0;
}

export function detectBpm(
  samples: Float32Array,
  sampleRate: number
): { bpm: number | null; confidence: number } {
  if (samples.length < sampleRate * 1.2 || sampleRate <= 0) {
    return { bpm: null, confidence: 0 };
  }

  // Analyze up to 45 seconds from the body of the track to avoid long ambient intros
  const maxSamples = Math.floor(sampleRate * 45);
  let startSample = 0;
  let analyzeLen = samples.length;
  if (samples.length > maxSamples) {
    startSample = Math.floor((samples.length - maxSamples) * 0.25);
    analyzeLen = maxSamples;
  }

  // ~100 Hz onset envelope rate
  const hopSize = Math.max(64, Math.round(sampleRate / 100));
  const envRate = sampleRate / hopSize;
  const numFrames = Math.floor(analyzeLen / hopSize);
  if (numFrames < 150) {
    return { bpm: null, confidence: 0 };
  }

  // 1-pole lowpass (~200 Hz) for kick/bass emphasis
  const dt = 1 / sampleRate;
  const rc = 1 / (2 * Math.PI * 200);
  const alpha = dt / (rc + dt);

  const lowEnergy = new Float64Array(numFrames);
  const fullEnergy = new Float64Array(numFrames);

  let lp = 0;
  let maxAbs = 0;
  for (let f = 0; f < numFrames; f++) {
    const offset = startSample + f * hopSize;
    let sumLow = 0;
    let sumFull = 0;
    for (let i = 0; i < hopSize; i++) {
      const s = samples[offset + i];
      const abs = s < 0 ? -s : s;
      if (abs > maxAbs) maxAbs = abs;
      lp += alpha * (s - lp);
      sumLow += lp * lp;
      sumFull += s * s;
    }
    lowEnergy[f] = Math.log1p((sumLow / hopSize) * 1000);
    fullEnergy[f] = Math.log1p((sumFull / hopSize) * 1000);
  }

  if (maxAbs < 1e-5) {
    return { bpm: null, confidence: 0 };
  }

  // Positive first-difference onset strength envelope
  const onset = new Float64Array(numFrames);
  let onsetMean = 0;
  for (let f = 1; f < numFrames; f++) {
    const dLow = Math.max(0, lowEnergy[f] - lowEnergy[f - 1]);
    const dFull = Math.max(0, fullEnergy[f] - fullEnergy[f - 1]);
    const val = dLow * 0.6 + dFull * 0.4;
    onset[f] = val;
    onsetMean += val;
  }
  onsetMean /= numFrames;

  let onsetEnergy = 0;
  for (let f = 0; f < numFrames; f++) {
    onset[f] = Math.max(0, onset[f] - onsetMean * 0.5);
    onsetEnergy += onset[f] * onset[f];
  }
  if (onsetEnergy < 1e-9) {
    return { bpm: null, confidence: 0 };
  }

  // Compute raw normalized autocorrelation across 55..200 BPM lags
  const minLag = Math.max(4, Math.floor((60 * envRate) / 200));
  const maxLag = Math.min(
    Math.floor(numFrames / 2),
    Math.ceil((60 * envRate) / 55)
  );
  if (maxLag <= minLag) {
    return { bpm: null, confidence: 0 };
  }

  const acf = new Float64Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const count = numFrames - lag;
    for (let i = 0; i < count; i++) {
      sum += onset[i] * onset[i + lag];
    }
    acf[lag] = sum / count;
  }

  // Score candidate integer BPMs 65..175 with octave weighting and harmonic reinforcement
  let bestBpm = 0;
  let bestScore = -1;
  let secondBestBpm = 0;

  const sampleAcfAtBpm = (bpm: number): number => {
    const exactLag = (60 * envRate) / bpm;
    if (exactLag < minLag || exactLag > maxLag) return 0;
    const lo = Math.floor(exactLag);
    const hi = Math.min(maxLag, lo + 1);
    const frac = exactLag - lo;
    return acf[lo] * (1 - frac) + acf[hi] * frac;
  };

  for (let bpm = 65; bpm <= 175; bpm++) {
    const primary = sampleAcfAtBpm(bpm);
    const half = sampleAcfAtBpm(bpm * 0.5); // 2x period (should also correlate)
    const double = sampleAcfAtBpm(bpm * 2); // 0.5x period (subdivisions)

    // Mild perceptual weighting centered around typical vocal/beat groove (108 BPM)
    const logDist = Math.log2(bpm / 108);
    const prior = Math.exp(-0.5 * Math.pow(logDist / 0.55, 2));

    const score = (primary * 0.72 + half * 0.2 + double * 0.08) * prior;
    if (score > bestScore) {
      secondBestBpm = bestBpm;
      bestScore = score;
      bestBpm = bpm;
    }
  }

  if (bestBpm === 0 || bestScore <= 0) {
    return { bpm: null, confidence: 0 };
  }

  // Check if double/half tempo is strongly favored
  const rawPrimary = sampleAcfAtBpm(bestBpm);
  if (bestBpm * 2 <= 165) {
    const doubleVal = sampleAcfAtBpm(bestBpm * 2);
    if (doubleVal >= rawPrimary * 0.88 && bestBpm < 85) {
      bestBpm *= 2;
    }
  } else if (bestBpm * 0.5 >= 68) {
    const halfVal = sampleAcfAtBpm(bestBpm * 0.5);
    if (halfVal > rawPrimary * 1.18 && bestBpm > 148) {
      bestBpm = Math.round(bestBpm * 0.5);
    }
  }

  // Fine fractional refinement in +/- 1.5 BPM around winner
  let refinedBpm = bestBpm;
  let refinedScore = sampleAcfAtBpm(bestBpm);
  for (let delta = -1.5; delta <= 1.5; delta += 0.25) {
    const candidate = bestBpm + delta;
    const val = sampleAcfAtBpm(candidate);
    if (val > refinedScore) {
      refinedScore = val;
      refinedBpm = candidate;
    }
  }

  const finalBpm = Math.round(refinedBpm);
  const meanAcf = acf.reduce((acc, v) => acc + v, 0) / Math.max(1, maxLag - minLag);
  const snr = meanAcf > 1e-12 ? refinedScore / meanAcf : 0;
  const confidence = Math.max(0, Math.min(1, (snr - 1) / 3));

  void secondBestBpm;
  return {
    bpm: finalBpm,
    confidence: Number(confidence.toFixed(2)),
  };
}

export function detectMusicalKey(
  samples: Float32Array,
  sampleRate: number
): {
  key: string | null;
  root: string | null;
  mode: 'Major' | 'Minor' | null;
  confidence: number;
} {
  const fftSize = 4096;
  if (samples.length < fftSize || sampleRate <= 0) {
    return { key: null, root: null, mode: null, confidence: 0 };
  }

  // Hann window
  const hann = new Float64Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  }

  const chroma = new Array<number>(12).fill(0);
  const maxFrames = 36;
  const spanStart = Math.floor(samples.length * 0.08);
  const spanEnd = Math.max(spanStart + fftSize, Math.floor(samples.length * 0.92));
  const available = spanEnd - fftSize - spanStart;
  const frameCount = Math.min(maxFrames, Math.max(1, Math.floor(available / fftSize) + 1));
  const step = frameCount > 1 ? Math.floor(available / (frameCount - 1)) : 0;

  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);

  const minBin = Math.max(1, Math.floor((65 * fftSize) / sampleRate));
  const maxBin = Math.min(
    fftSize >> 1,
    Math.ceil((2000 * fftSize) / sampleRate)
  );

  for (let f = 0; f < frameCount; f++) {
    const start = Math.min(samples.length - fftSize, spanStart + f * step);
    for (let i = 0; i < fftSize; i++) {
      re[i] = samples[start + i] * hann[i];
      im[i] = 0;
    }

    fftInPlace(re, im);

    for (let bin = minBin; bin <= maxBin; bin++) {
      const mag = Math.sqrt(re[bin] * re[bin] + im[bin] * im[bin]);
      if (mag < 1e-6) continue;

      const freq = (bin * sampleRate) / fftSize;
      const midi = 69 + 12 * Math.log2(freq / 440);
      const nearestMidi = Math.round(midi);
      const detune = Math.abs(midi - nearestMidi);
      // Weight sharper harmonic peaks higher and downweight broadband percussive wash
      const tuningWeight = Math.max(0.2, 1 - detune * 1.4);
      const pc = ((nearestMidi % 12) + 12) % 12;
      chroma[pc] += Math.log1p(mag) * tuningWeight;
    }
  }

  const totalChroma = chroma.reduce((sum, v) => sum + v, 0);
  if (totalChroma < 1e-4) {
    return { key: null, root: null, mode: null, confidence: 0 };
  }

  // Check if chroma is reasonably tonal rather than flat white noise
  const maxVal = Math.max(...chroma);
  const minVal = Math.min(...chroma);
  if (maxVal - minVal < totalChroma * 0.015) {
    return { key: null, root: null, mode: null, confidence: 0 };
  }

  let bestCorr = -Infinity;
  let bestRootIdx = 0;
  let bestMode: 'Major' | 'Minor' = 'Major';

  for (let root = 0; root < 12; root++) {
    const rotated = new Array<number>(12);
    for (let i = 0; i < 12; i++) {
      rotated[i] = chroma[(root + i) % 12];
    }

    const majCorr = pearsonCorrelation(rotated, MAJOR_PROFILE);
    if (majCorr > bestCorr) {
      bestCorr = majCorr;
      bestRootIdx = root;
      bestMode = 'Major';
    }

    const minCorr = pearsonCorrelation(rotated, MINOR_PROFILE);
    if (minCorr > bestCorr) {
      bestCorr = minCorr;
      bestRootIdx = root;
      bestMode = 'Minor';
    }
  }

  if (bestCorr <= 0.15) {
    return { key: null, root: null, mode: null, confidence: 0 };
  }

  const rootName =
    bestMode === 'Major' ? MAJOR_NAMES[bestRootIdx] : MINOR_NAMES[bestRootIdx];

  return {
    key: `${rootName} ${bestMode}`,
    root: rootName,
    mode: bestMode,
    confidence: Number(Math.max(0, Math.min(1, bestCorr)).toFixed(2)),
  };
}

export function analyzeAudioPcm(
  samples: Float32Array,
  sampleRate: number
): BeatAnalysisResult {
  const durationSeconds = sampleRate > 0 ? samples.length / sampleRate : 0;
  const tempo = detectBpm(samples, sampleRate);
  const keyResult = detectMusicalKey(samples, sampleRate);

  return {
    bpm: tempo.bpm,
    bpmConfidence: tempo.confidence,
    key: keyResult.key,
    keyRoot: keyResult.root,
    keyMode: keyResult.mode,
    keyConfidence: keyResult.confidence,
    durationSeconds,
  };
}
