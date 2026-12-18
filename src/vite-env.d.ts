/// <reference types="vite/client" />

/** File name of the content-hashed CMU dictionary asset (see vite/offlinePlugin.ts). */
declare const __CMUDICT_FILE__: string;

interface ImportMetaEnv {
  /** OAuth 2.0 Web client ID used for Google Drive sync. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Discord application (client) ID, used when running as a Discord Activity. */
  readonly VITE_DISCORD_CLIENT_ID?: string;
  /** https URL of the tip jar page (Ko-fi, GitHub Sponsors, …). */
  readonly VITE_TIP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
