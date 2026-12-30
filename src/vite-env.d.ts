/// <reference types="vite/client" />

/** File name of the content-hashed CMU dictionary asset (see vite/offlinePlugin.ts). */
declare const __CMUDICT_FILE__: string;

/** True in Cloudflare's builds of branches other than main (see vite/previewBuild.ts). */
declare const __PREVIEW_BUILD__: boolean;

/** True in every build made by Vercel (see vite/previewBuild.ts). */
declare const __VERCEL_BUILD__: boolean;

interface ImportMetaEnv {
  /** OAuth 2.0 Web client ID used for Google Drive sync. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Discord application (client) ID, used when running as a Discord Activity. */
  readonly VITE_DISCORD_CLIENT_ID?: string;
  /** Supabase project URL. Used by the dev server, preview builds and Vercel copies; the live app uses a URL mapping. */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase publishable key, for the shared pad. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** https URL of the tip jar page (Ko-fi, GitHub Sponsors, …). */
  readonly VITE_TIP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
