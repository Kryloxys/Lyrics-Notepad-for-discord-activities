import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './session';

const APP_ID = '1000000000000000001';
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);

const discord = await makeDiscordKey();
const supabase = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
])) as CryptoKeyPair;
const privateJwk = { ...(await crypto.subtle.exportKey('jwk', supabase.privateKey)), kid: 'test-key' };

async function makeDiscordKey() {
  const pair = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
  const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('hex');
  return { sign: pair.privateKey, publicKey };
}

type Env = Parameters<typeof worker.fetch>[1];

function makeEnv(changes: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response('a file') },
    PASS_LIMIT: { limit: async () => ({ success: true }) },
    DISCORD_APP_ID: APP_ID,
    DISCORD_PUBLIC_KEY: discord.publicKey,
    ALLOW_DEVELOPER_SESSIONS: 'false',
    SUPABASE_SIGNING_KEY: JSON.stringify(privateJwk),
    ...changes,
  };
}

function makeNote(changes: Record<string, unknown> = {}) {
  return {
    application_id: APP_ID,
    user_id: '2000000000000000002',
    channel_id: '3000000000000000003',
    guild_id: '4000000000000000004',
    is_developer: false,
    created_at: now() - 60,
    expires_at: now() + DAY / 2,
    ...changes,
  };
}

/** The headers Discord's proxy adds for a note. */
async function signed(note: object, key = discord.sign) {
  const payload = new TextEncoder().encode(JSON.stringify(note));
  const signature = await crypto.subtle.sign('Ed25519', key, payload);
  return {
    'X-Signature-Ed25519': Buffer.from(signature).toString('base64'),
    'X-Signature-Timestamp': String((note as { created_at?: number }).created_at),
    'X-Discord-Proxy-Payload': Buffer.from(payload).toString('base64'),
  };
}

async function ask(
  headers: Record<string, string>,
  { env = makeEnv(), body = { instanceId: 'i-1-gc-4-3' }, method = 'POST', path = '/api/session' }: {
    env?: Env;
    body?: unknown;
    method?: string;
    path?: string;
  } = {}
) {
  const response = await worker.fetch(
    new Request(`https://notepad.example${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
    }),
    env
  );
  const text = await response.text();
  return { status: response.status, headers: response.headers, text, json: JSON.parse(text) };
}

async function refused(result: ReturnType<typeof ask>, status: number, error: string) {
  const { status: actual, json, headers } = await result;
  assert.deepEqual([actual, json], [status, { error }]);
  assert.equal(headers.get('Cache-Control'), 'no-store');
}

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());

test('a person Discord vouches for gets a pass for one pad', async () => {
  const { status, headers, json } = await ask(await signed(makeNote()));
  assert.equal(status, 200);
  assert.equal(headers.get('Cache-Control'), 'no-store');
  assert.equal(headers.get('Access-Control-Allow-Origin'), null);
  assert.match(json.room, /^pad-[0-9a-f]{40}$/);

  const [header, claims, signature] = json.token.split('.');
  assert.deepEqual(decode(header), { alg: 'ES256', kid: 'test-key', typ: 'JWT' });
  const { sub, iat, exp, ...rest } = decode(claims);
  assert.deepEqual(rest, { role: 'authenticated', aud: 'authenticated', pad_topic: json.room });
  assert.match(sub, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(exp - iat, 600);
  assert.equal(json.expiresAt, exp);
  assert.equal(json.expiresIn, 600);

  const verified = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    supabase.publicKey,
    Buffer.from(signature, 'base64url'),
    Buffer.from(`${header}.${claims}`)
  );
  assert.ok(verified);
});

test('no note, or a note Discord did not sign, is refused', async () => {
  await refused(ask({}), 401, 'not_verified');

  const good = await signed(makeNote());
  for (const name of Object.keys(good)) {
    const { [name as keyof typeof good]: _, ...missing } = good;
    await refused(ask(missing), 401, 'not_verified');
  }
  await refused(ask({ ...good, 'X-Signature-Ed25519': 'not base64!' }), 401, 'not_verified');
  await refused(ask({ ...good, 'X-Signature-Ed25519': btoa('too short') }), 401, 'not_verified');

  const stranger = await makeDiscordKey();
  await refused(ask(await signed(makeNote(), stranger.sign)), 401, 'not_verified');

  const altered = await signed(makeNote({ user_id: '5' }));
  await refused(
    ask({ ...good, 'X-Discord-Proxy-Payload': altered['X-Discord-Proxy-Payload'] }),
    401,
    'not_verified'
  );
});

test('a signed note that is old, or not for this app and a channel, is refused', async () => {
  await refused(ask(await signed(makeNote({ expires_at: now() - 1 }))), 401, 'expired');
  await refused(ask(await signed(makeNote({ expires_at: undefined }))), 401, 'not_verified');
  await refused(ask(await signed(makeNote({ application_id: '9' }))), 401, 'not_verified');
  await refused(ask(await signed(makeNote({ channel_id: undefined }))), 401, 'not_verified');
  await refused(ask(await signed(makeNote({ user_id: undefined }))), 401, 'not_verified');
  await refused(
    ask({ ...(await signed(makeNote())), 'X-Signature-Timestamp': String(now()) }),
    401,
    'not_verified'
  );
});

test('developer sessions need the setting that allows them', async () => {
  const headers = await signed(makeNote({ is_developer: true }));
  await refused(ask(headers), 403, 'developer_session');
  const env = makeEnv({ ALLOW_DEVELOPER_SESSIONS: 'true' });
  assert.equal((await ask(headers, { env })).status, 200);
});

test('a bad instance ID is refused', async () => {
  const headers = await signed(makeNote());
  for (const instanceId of [undefined, '', 5, ['i-1'], 'i 1', 'x'.repeat(201)]) {
    await refused(ask(headers, { body: { instanceId } }), 400, 'bad_request');
  }
  await refused(ask(headers, { body: null }), 400, 'bad_request');
  await refused(ask({ ...headers, 'Content-Length': '5000' }), 413, 'bad_request');
});

test('the pad depends on the app, the verified channel and the instance', async () => {
  const room = async (note: Record<string, unknown>, instanceId = 'i-1', env = makeEnv()) =>
    (await ask(await signed(makeNote(note)), { body: { instanceId }, env })).json.room;
  const first = await room({});
  assert.equal(await room({ user_id: '7' }), first);
  assert.notEqual(await room({ channel_id: '8' }), first);
  assert.notEqual(await room({}, 'i-2'), first);
  assert.notEqual(await room({ application_id: '9' }, 'i-1', makeEnv({ DISCORD_APP_ID: '9' })), first);
});

test('a pass never outlives Discord’s note', async () => {
  const expires_at = now() + 90;
  const { json } = await ask(await signed(makeNote({ expires_at })));
  assert.equal(json.expiresAt, expires_at);
  assert.equal(decode(json.token.split('.')[1]).exp, expires_at);
  assert.ok(json.expiresIn <= 90);
});

test('passes are limited per verified person', async () => {
  const keys: string[] = [];
  const env = makeEnv({
    PASS_LIMIT: { limit: async ({ key }) => ({ success: keys.push(key) <= 1 }) },
  });
  await refused(ask({}, { env }), 401, 'not_verified');
  assert.deepEqual(keys, [], 'strangers cannot use up someone’s allowance');
  const headers = await signed(makeNote());
  assert.equal((await ask(headers, { env })).status, 200);
  await refused(ask(headers, { env }), 429, 'too_many');
  assert.deepEqual(keys, ['2000000000000000002', '2000000000000000002']);
});

test('only JSON posted from the Activity itself is accepted', async () => {
  const headers = await signed(makeNote());
  const from = (Origin: string) => ask({ ...headers, Origin });
  assert.equal((await from(`https://${APP_ID}.discordsays.com`)).status, 200);
  await refused(from('https://9.discordsays.com'), 403, 'bad_request');
  await refused(from('null'), 403, 'bad_request');
  await refused(ask({ ...headers, 'Content-Type': 'text/plain' }), 415, 'bad_request');
  for (const method of ['GET', 'OPTIONS', 'DELETE']) {
    const response = await ask(headers, { method });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('Allow'), 'POST');
  }
  assert.equal((await ask(headers, { path: '/api/other' })).status, 404);
});

test('other addresses are left to the file server', async () => {
  const response = await worker.fetch(new Request('https://notepad.example/missing.js'), makeEnv());
  assert.equal(await response.text(), 'a file');
});

test('missing or damaged settings are reported, and nothing secret is logged or sent', async (t) => {
  const logged: unknown[] = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    t.mock.method(console, level, (...args: unknown[]) => void logged.push(...args));
  }
  const headers = await signed(makeNote());
  const seen: string[] = [];
  const check = async (changes: Partial<Env>, sent: Record<string, string> = headers) => {
    const result = await ask(sent, { env: makeEnv(changes) });
    seen.push(result.text.replace(/"token":"[^"]*"/, ''));
    return [result.status, result.json.error];
  };
  const secret = JSON.stringify(privateJwk);
  assert.deepEqual(await check({ SUPABASE_SIGNING_KEY: undefined }), [500, 'not_set_up']);
  assert.deepEqual(await check({ SUPABASE_SIGNING_KEY: secret.slice(0, -9) }), [500, 'not_set_up']);
  assert.deepEqual(await check({ SUPABASE_SIGNING_KEY: `[${secret}]` }), [500, 'not_set_up']);
  assert.deepEqual(await check({ DISCORD_APP_ID: '' }), [500, 'not_set_up']);
  assert.deepEqual(await check({ DISCORD_PUBLIC_KEY: 'abc' }), [500, 'not_set_up']);
  assert.deepEqual(await check({}, {}), [401, 'not_verified']);
  assert.deepEqual(await check({}), [200, undefined]);

  const everything = JSON.stringify([logged, seen]);
  assert.ok(logged.length > 0);
  for (const hidden of [privateJwk.d!, '2000000000000000002', '3000000000000000003', ...Object.values(headers)]) {
    assert.ok(!everything.includes(hidden));
  }
  assert.ok(!everything.includes('eyJ'), 'no pass in the logs');
});
