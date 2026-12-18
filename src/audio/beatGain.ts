/** Beat gain helpers: the beat's boost/cut runs through a Web Audio GainNode. */

export const GAIN_MIN_DB = -12;
export const GAIN_MAX_DB = 12;

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function clampDb(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.min(GAIN_MAX_DB, Math.max(GAIN_MIN_DB, Math.round(db)));
}

export function formatDb(db: number): string {
  if (db === 0) return '0 dB';
  return `${db > 0 ? '+' : '−'}${Math.abs(db)} dB`;
}

const MIX_KEY = 'cadence.beatMix';

export interface BeatMix {
  volume: number;
  gainDb: number;
}

export function readBeatMix(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): BeatMix {
  try {
    const raw = JSON.parse(storage?.getItem(MIX_KEY) ?? 'null') as Partial<BeatMix> | null;
    const volume = Number(raw?.volume);
    return {
      volume: Number.isFinite(volume) && volume >= 0 && volume <= 1 ? volume : 0.85,
      gainDb: clampDb(Number(raw?.gainDb ?? 0)),
    };
  } catch {
    return { volume: 0.85, gainDb: 0 };
  }
}

export function writeBeatMix(mix: BeatMix, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(MIX_KEY, JSON.stringify(mix));
  } catch {
    // Ignore storage errors
  }
}
