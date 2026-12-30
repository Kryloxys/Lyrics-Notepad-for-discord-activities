import { IN_DISCORD } from '../discord/launch';

export interface SharedPadConfig {
  endpoint: string;
  publishableKey: string;
  instanceId: string;
}

/** The Supabase project's own address, or null when it is not set. */
function directEndpoint(): string | null {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  return url ? `${url.replace(/^http/, 'ws').replace(/\/$/, '')}/realtime/v1` : null;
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
    // Test copies are opened with Discord's Application URL Override, which skips
    // Discord's proxy and its URL mappings.
    if (__PREVIEW_BUILD__) {
      const endpoint = directEndpoint();
      return endpoint
        ? { endpoint, publishableKey, instanceId: params.get('instance_id') ?? '' }
        : null;
    }

    // Discord only lets an Activity reach its own address. The `/supabase` URL
    // mapping in the Developer Portal forwards this to the Supabase project.
    return {
      endpoint: `wss://${window.location.host}/supabase/realtime/v1`,
      publishableKey,
      instanceId: params.get('instance_id') ?? '',
    };
  }

  // `bun run dev` and Vercel copies only: open /?room=anything in two tabs to try
  // a shared pad. Discord's instance IDs start with "i-", so the prefixes keep these
  // rooms apart from real ones.
  if (import.meta.env.DEV || __VERCEL_BUILD__) {
    const room = params.get('room');
    const endpoint = directEndpoint();
    if (room && endpoint) {
      return { endpoint, publishableKey, instanceId: `${__VERCEL_BUILD__ ? 'vercel' : 'dev'}:${room}` };
    }
  }
  return null;
}

/** Read once at startup, before anything can rewrite the address. */
export const SHARED_PAD_CONFIG = readConfig();
