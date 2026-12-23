/**
 * The only server code in this app. It runs for `/api/` addresses, checks with
 * Discord's signature who is asking, and hands out a short-lived pass that lets
 * that person into one shared pad. Everything else is served as static files.
 *
 * Never log a pass, a header or a request here: they work like passwords.
 */

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  PASS_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
  /** The Discord app's ID and public key. Both are public. */
  DISCORD_APP_ID: string;
  DISCORD_PUBLIC_KEY: string;
  /** "true" also lets in Discord's developer sessions, which exist only for testing. */
  ALLOW_DEVELOPER_SESSIONS?: string;
  /** Secret: the private key (a JWK) whose public half Supabase trusts. */
  SUPABASE_SIGNING_KEY?: string;
}

/** What Discord's proxy says about whoever sent a request, once its signature is checked. */
interface DiscordNote {
  application_id: string;
  user_id: string;
  channel_id: string;
  is_developer: boolean;
  created_at: number;
  expires_at: number;
}

type RefusalCode =
  | 'bad_request'
  | 'not_verified'
  | 'expired'
  | 'developer_session'
  | 'too_many'
  | 'not_set_up';

class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: RefusalCode
  ) {
    super(code);
  }
}

const PASS_SECONDS = 600;
const MAX_BODY_LENGTH = 1000;
const SNOWFLAKE = /^\d{1,20}$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    // Addresses with no matching file also arrive here. Let the file server say so.
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (pathname !== '/api/session') return reply(404, { error: 'not_found' });
    if (request.method !== 'POST') return reply(405, { error: 'bad_request' }, { Allow: 'POST' });
    try {
      return reply(200, await createPass(request, env));
    } catch (err) {
      if (err instanceof Refusal) return reply(err.status, { error: err.code });
      // The message could quote a secret, so log only what kind of error it was
      console.error('Could not make a pass:', err instanceof Error ? err.name : typeof err);
      return reply(500, { error: 'not_set_up' });
    }
  },
};

async function createPass(request: Request, env: Env) {
  const origin = request.headers.get('Origin');
  const ownOrigins = [`https://${env.DISCORD_APP_ID}.discordsays.com`, new URL(request.url).origin];
  if (origin && !ownOrigins.includes(origin)) throw new Refusal(403, 'bad_request');
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') ?? '')) {
    throw new Refusal(415, 'bad_request');
  }

  // Before the checks on the person, so that anyone can see whether set-up is complete
  const signingKey = await readSigningKey(env);
  const now = Math.floor(Date.now() / 1000);
  const note = await readDiscordNote(request.headers, env, now);
  const { success } = await env.PASS_LIMIT.limit({ key: note.user_id });
  if (!success) throw new Refusal(429, 'too_many');

  const room = await roomFor(note, await readInstanceId(request));
  const expiresAt = Math.min(now + PASS_SECONDS, note.expires_at);
  const token = await sign(signingKey, {
    role: 'authenticated',
    aud: 'authenticated',
    // Supabase wants a UUID here. A random one says nothing about the Discord account.
    sub: crypto.randomUUID(),
    // The access rules in supabase/migrations compare this with the pad being joined
    pad_topic: room,
    iat: now,
    exp: expiresAt,
  });
  // `expiresIn` is for devices whose clock is wrong
  return { token, room, expiresAt, expiresIn: expiresAt - now };
}

/**
 * Discord's proxy adds a signed note to each request from the Activity. Anyone
 * can send these headers, so nothing in them counts until the signature does.
 * https://docs.discord.com/developers/activities/development-guides/multiplayer-experience#validating-proxy-request-headers
 */
async function readDiscordNote(headers: Headers, env: Env, now: number): Promise<DiscordNote> {
  const key = await crypto.subtle.importKey(
    'raw',
    fromHex(env.DISCORD_PUBLIC_KEY),
    'Ed25519',
    false,
    ['verify']
  );
  const signature = fromBase64(headers.get('X-Signature-Ed25519'));
  const payload = fromBase64(headers.get('X-Discord-Proxy-Payload'));
  if (signature?.length !== 64 || !payload) throw new Refusal(401, 'not_verified');
  if (!(await crypto.subtle.verify('Ed25519', key, signature, payload))) {
    throw new Refusal(401, 'not_verified');
  }

  const note = JSON.parse(new TextDecoder().decode(payload)) as DiscordNote;
  if (
    String(note.created_at) !== headers.get('X-Signature-Timestamp') ||
    note.application_id !== env.DISCORD_APP_ID ||
    !SNOWFLAKE.test(note.user_id) ||
    !SNOWFLAKE.test(note.channel_id) ||
    !Number.isInteger(note.expires_at)
  ) {
    throw new Refusal(401, 'not_verified');
  }
  if (note.expires_at <= now) throw new Refusal(401, 'expired');
  if (note.is_developer && env.ALLOW_DEVELOPER_SESSIONS !== 'true') {
    throw new Refusal(403, 'developer_session');
  }
  return note;
}

async function readInstanceId(request: Request): Promise<string> {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY_LENGTH) {
    throw new Refusal(413, 'bad_request');
  }
  const body = await request.json().catch(() => null);
  const instanceId: unknown = body?.instanceId;
  if (typeof instanceId !== 'string' || !/^[\w.:-]{1,200}$/.test(instanceId)) {
    throw new Refusal(400, 'bad_request');
  }
  return instanceId;
}

/**
 * The channel comes from Discord's signed note and the instance ID from the
 * device. Using both means that a leaked instance ID leads somewhere else for
 * anyone who did not open the app from the same channel.
 */
async function roomFor(note: DiscordNote, instanceId: string): Promise<string> {
  const name = `${note.application_id}:${note.channel_id}:${instanceId}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `pad-${hex.slice(0, 40)}`;
}

interface SigningKey {
  id: string;
  key: CryptoKey;
}

async function readSigningKey(env: Env): Promise<SigningKey> {
  if (!env.DISCORD_APP_ID || !env.DISCORD_PUBLIC_KEY || !env.SUPABASE_SIGNING_KEY) {
    throw new Refusal(500, 'not_set_up');
  }
  const { kid, kty, crv, x, y, d } = JSON.parse(env.SUPABASE_SIGNING_KEY) as JsonWebKey & { kid?: string };
  if (!kid || !d) throw new Refusal(500, 'not_set_up');
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty, crv, x, y, d },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  return { id: kid, key };
}

async function sign({ id, key }: SigningKey, claims: object): Promise<string> {
  const encode = (value: object) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
  const text = `${encode({ alg: 'ES256', kid: id, typ: 'JWT' })}.${encode(claims)}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(text)
  );
  return `${text}.${toBase64Url(new Uint8Array(signature))}`;
}

function reply(status: number, body: object, headers: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64(text: string | null): Uint8Array<ArrayBuffer> | null {
  if (!text) return null;
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function fromHex(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}
