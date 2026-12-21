import { IN_DISCORD } from '../discord/launch';

export interface SharedPadConfig {
  endpoint: string;
  publishableKey: string;
  instanceId: string;
}

/**
 * Where to connect, or null when shared pads are not available. That is always
 * the case on the normal website.
 */
function readConfig(): SharedPadConfig | null {
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!publishableKey) return null;
  const params = new URLSearchParams(window.location.search);

  if (IN_DISCORD) {
    // Discord only lets an Activity reach its own address. The `/supabase` URL
    // mapping in the Developer Portal forwards this to the Supabase project.
    return {
      endpoint: `wss://${window.location.host}/supabase/realtime/v1`,
      publishableKey,
      instanceId: params.get('instance_id') ?? '',
    };
  }

  // `bun run dev` only: open /?room=anything in two tabs to try a shared pad.
  if (import.meta.env.DEV) {
    const room = params.get('room');
    const url = import.meta.env.VITE_SUPABASE_URL?.trim();
    if (room && url) {
      return {
        endpoint: `${url.replace(/^http/, 'ws').replace(/\/$/, '')}/realtime/v1`,
        publishableKey,
        instanceId: `dev:${room}`,
      };
    }
  }
  return null;
}

/** Read once at startup, before anything can rewrite the address. */
export const SHARED_PAD_CONFIG = readConfig();
