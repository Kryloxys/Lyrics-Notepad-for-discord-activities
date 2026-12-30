import fs from 'node:fs';
import path from 'node:path';
import { loadEnv, type Plugin, type ResolvedConfig } from 'vite';

/**
 * Cloudflare builds every branch and names it in WORKERS_CI_BRANCH. `main` is
 * the live app; any other branch is a test copy. The variable is not set on
 * other computers, so local builds count as live ones.
 */
export function isPreviewBranch(branch: string | undefined): boolean {
  const name = branch?.trim();
  return Boolean(name) && name !== 'main';
}

/**
 * Vercel sets VERCEL=1 while it builds. Its copies are for trying the app in a
 * browser, so they all allow `/?room=name`, whatever the branch.
 */
export function isVercelBuild(vercel: string | undefined): boolean {
  return vercel === '1';
}

/** Adds the Supabase project's WebSocket address to the page's allowed connections. */
export function allowSupabase(headers: string, supabaseUrl: string | undefined): string {
  if (!supabaseUrl?.trim()) {
    throw new Error('A preview build needs VITE_SUPABASE_URL.');
  }
  const { host } = new URL(supabaseUrl.trim());
  const policy = /^(\s+Content-Security-Policy:.*; connect-src 'self');/gm;
  if (headers.match(policy)?.length !== 1) {
    throw new Error("Expected one Content-Security-Policy line with connect-src 'self' in _headers.");
  }
  return headers.replace(policy, `$1 wss://${host};`);
}

/**
 * Test copies are opened with Discord's Application URL Override, which skips
 * Discord's proxy and with it the `/supabase` URL mapping. They connect to
 * Supabase directly instead, so their copy of `_headers` has to allow it.
 */
export function previewBuildPlugin(): Plugin {
  let config: ResolvedConfig;
  let isPreview = false;

  return {
    name: 'preview-build',

    config(_, { command }) {
      isPreview = command === 'build' && isPreviewBranch(process.env.WORKERS_CI_BRANCH);
      const isVercel = command === 'build' && isVercelBuild(process.env.VERCEL);
      return {
        define: {
          __PREVIEW_BUILD__: JSON.stringify(isPreview),
          __VERCEL_BUILD__: JSON.stringify(isVercel),
        },
      };
    },

    configResolved(resolved) {
      config = resolved;
    },

    closeBundle(error?: Error) {
      if (error || !isPreview) return;
      const file = path.resolve(config.root, config.build.outDir, '_headers');
      const env = loadEnv(config.mode, config.envDir || config.root);
      fs.writeFileSync(file, allowSupabase(fs.readFileSync(file, 'utf8'), env.VITE_SUPABASE_URL));
    },
  };
}
