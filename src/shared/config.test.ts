import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, type Rolldown } from 'vite';
import { allowSupabase, isPreviewBranch, isVercelBuild } from '../../vite/previewBuild';

const SUPABASE = 'https://project.supabase.co';
const DISCORD = '?frame_id=a&instance_id=i-1&platform=desktop';
const HEADERS = fs.readFileSync(path.resolve(import.meta.dirname, '../../public/_headers'), 'utf8');

/** Builds config.ts the way Vite does for the given kind of build, then runs it at an address. */
async function configFor(kind: 'live' | 'preview' | 'vercel' | 'dev', search: string, url = SUPABASE) {
  const [output] = (await build({
    configFile: false,
    envFile: false,
    logLevel: 'silent',
    define: {
      __PREVIEW_BUILD__: String(kind === 'preview'),
      __VERCEL_BUILD__: String(kind === 'vercel'),
      'import.meta.env.DEV': String(kind === 'dev'),
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"key"',
    },
    build: {
      write: false,
      lib: { entry: path.resolve(import.meta.dirname, 'config.ts'), formats: ['es'], fileName: 'config' },
    },
  })) as Rolldown.RolldownOutput[];
  const { code } = output.output[0];
  const location = { search, host: 'app.example' };
  const run = new Function(
    'globalThis',
    'window',
    code.replace(/export\s*\{\s*(\w+) as SHARED_PAD_CONFIG\s*\};?/, 'return $1;')
  );
  return { code, config: run({ location }, { location }) };
}

test('the live app in Discord connects through the /supabase mapping', async () => {
  const { code, config } = await configFor('live', DISCORD);
  assert.deepEqual(config, {
    endpoint: 'wss://app.example/supabase/realtime/v1',
    publishableKey: 'key',
    instanceId: 'i-1',
  });
  assert.ok(!code.includes('project.supabase.co'));
});

test('a preview in Discord connects straight to Supabase', async () => {
  const expected = {
    endpoint: 'wss://project.supabase.co/realtime/v1',
    publishableKey: 'key',
    instanceId: 'i-1',
  };
  assert.deepEqual((await configFor('preview', DISCORD)).config, expected);
  assert.deepEqual((await configFor('preview', DISCORD, `${SUPABASE}/`)).config, expected);
});

test('the website has no shared pad on Cloudflare, live or preview', async () => {
  assert.equal((await configFor('live', '?room=x')).config, null);
  assert.equal((await configFor('preview', '?room=x')).config, null);
});

test('the dev server connects straight to Supabase for ?room=, and through the mapping in Discord', async () => {
  assert.deepEqual((await configFor('dev', '?room=x')).config, {
    endpoint: 'wss://project.supabase.co/realtime/v1',
    publishableKey: 'key',
    instanceId: 'dev:x',
  });
  assert.equal((await configFor('dev', '')).config, null);
  assert.equal(
    (await configFor('dev', DISCORD)).config.endpoint,
    'wss://app.example/supabase/realtime/v1'
  );
});

test('a Vercel copy connects straight to Supabase for ?room=, in rooms of its own', async () => {
  assert.deepEqual((await configFor('vercel', '?room=x')).config, {
    endpoint: 'wss://project.supabase.co/realtime/v1',
    publishableKey: 'key',
    instanceId: 'vercel:x',
  });
  assert.equal((await configFor('vercel', '')).config, null);
  assert.equal((await configFor('vercel', '?room=')).config, null);
  // A room name cannot be made to look like one of Discord's instance IDs
  assert.equal((await configFor('vercel', '?room=i-1')).config.instanceId, 'vercel:i-1');
});

test('a Vercel copy opened with Discord parameters behaves like the live app', async () => {
  assert.deepEqual(
    (await configFor('vercel', `${DISCORD}&room=x`)).config,
    (await configFor('live', `${DISCORD}&room=x`)).config
  );
});

test('only VERCEL=1 marks a Vercel build', () => {
  assert.equal(isVercelBuild('1'), true);
  assert.equal(isVercelBuild(''), false);
  assert.equal(isVercelBuild('0'), false);
  assert.equal(isVercelBuild(undefined), false);
});

test('only branches other than main are previews', () => {
  assert.equal(isPreviewBranch('beat-sync'), true);
  assert.equal(isPreviewBranch('main'), false);
  assert.equal(isPreviewBranch(''), false);
  assert.equal(isPreviewBranch(undefined), false);
});

test('allowSupabase adds only the project address to connect-src', () => {
  const changed = allowSupabase(HEADERS, `${SUPABASE}/`);
  assert.ok(changed.includes("; connect-src 'self' wss://project.supabase.co; worker-src"));
  assert.equal(changed.replace(' wss://project.supabase.co', ''), HEADERS);
});

test('allowSupabase refuses headers or settings it does not expect', () => {
  assert.throws(() => allowSupabase('/*\n  X-Content-Type-Options: nosniff\n', SUPABASE), /connect-src/);
  assert.throws(() => allowSupabase(HEADERS.replace("connect-src 'self'", "connect-src 'none'"), SUPABASE), /connect-src/);
  assert.throws(() => allowSupabase(HEADERS + HEADERS, SUPABASE), /connect-src/);
  assert.throws(() => allowSupabase(HEADERS, undefined), /VITE_SUPABASE_URL/);
});
