import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Live mic monitoring: plays the microphone back through the speakers or
 * headphones so singers can hear themselves over the beat. Audio never leaves
 * the device and nothing is recorded.
 */

export type MonitorStatus = 'off' | 'starting' | 'on' | 'error';

const VOLUME_KEY = 'cadence.monitorVolume';

function readVolume(): number {
  try {
    const v = Number(window.localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(v) && v > 0 && v <= 1.5 ? v : 0.8;
  } catch {
    return 0.8;
  }
}

export function describeMicError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone access was blocked. Allow the mic for this site in your browser settings.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No microphone was found.';
  }
  if (name === 'NotReadableError') {
    return 'The microphone is in use by another app.';
  }
  return 'Could not start the microphone.';
}

/** False when an embedding page (such as Discord) does not let this frame use the mic. */
export function isMicAllowedByPage(): boolean {
  const policy = (
    document as Document & { featurePolicy?: { allowsFeature(name: string): boolean } }
  ).featurePolicy;
  return policy?.allowsFeature('microphone') ?? true;
}

export function useMicMonitor() {
  const [status, setStatus] = useState<MonitorStatus>('off');
  const [error, setError] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(readVolume);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const startTokenRef = useRef(0);

  const stop = useCallback(() => {
    startTokenRef.current += 1;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    gainRef.current = null;
    setStatus('off');
  }, []);

  const start = useCallback(async () => {
    const token = ++startTokenRef.current;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot use the microphone here.');
      setStatus('error');
      return;
    }
    setStatus('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          // Processing meant for calls adds delay and dulls a singing voice
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (token !== startTokenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      await ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      gain.gain.value = volume;
      source.connect(gain).connect(ctx.destination);
      streamRef.current = stream;
      ctxRef.current = ctx;
      gainRef.current = gain;
      // Turn off if the mic goes away (unplugged, permission revoked)
      stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (streamRef.current === stream) stop();
      });
      setStatus('on');
    } catch (err) {
      if (token !== startTokenRef.current) return;
      setError(describeMicError(err));
      setStatus('error');
    }
  }, [volume, stop]);

  const toggle = useCallback(() => {
    if (status === 'on' || status === 'starting') stop();
    else void start();
  }, [status, start, stop]);

  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    if (gainRef.current && ctxRef.current) {
      gainRef.current.gain.setTargetAtTime(v, ctxRef.current.currentTime, 0.02);
    }
    try {
      window.localStorage.setItem(VOLUME_KEY, String(v));
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Release the mic when the component goes away
  useEffect(() => stop, [stop]);

  return { status, error, volume, setVolume, toggle, stop };
}
