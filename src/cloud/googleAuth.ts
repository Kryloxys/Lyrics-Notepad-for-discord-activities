/**
 * Google sign-in for Drive sync, using the Google Identity Services token
 * model (browser-only OAuth: no backend, no client secret).
 */

import { IN_DISCORD } from '../discord/launch';

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }): TokenClient;
  hasGrantedAllScopes(response: TokenResponse, ...scopes: string[]): boolean;
  revoke(token: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } };
  }
}

export interface AccessToken {
  token: string;
  /** Epoch ms after which the token should be treated as expired. */
  expiresAt: number;
}

/** Null hides the sync feature, as in Discord, whose sandbox blocks Google sign-in. */
export function getGoogleClientId(): string | null {
  if (IN_DISCORD) return null;
  const id = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  return id ? id : null;
}

let scriptPromise: Promise<GoogleOAuth2> | null = null;

export function loadGoogleIdentity(): Promise<GoogleOAuth2> {
  const ready = window.google?.accounts?.oauth2;
  if (ready) return Promise.resolve(ready);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<GoogleOAuth2>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const oauth2 = window.google?.accounts?.oauth2;
      if (oauth2) resolve(oauth2);
      else reject(new Error('Google sign-in did not initialise'));
    };
    script.onerror = () => reject(new Error('Could not load Google sign-in. Are you online?'));
    document.head.appendChild(script);
  }).catch((err) => {
    scriptPromise = null;
    throw err;
  });
  return scriptPromise;
}

/**
 * Opens Google's consent popup (or reuses an existing grant) and resolves with
 * a short-lived access token. Call from a click handler so the popup is allowed.
 */
export async function requestDriveAccessToken(
  clientId: string,
  prompt: '' | 'consent' = ''
): Promise<AccessToken> {
  const oauth2 = await loadGoogleIdentity();
  return new Promise<AccessToken>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_APPDATA_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || response.error || 'Google sign-in failed'));
          return;
        }
        if (!oauth2.hasGrantedAllScopes(response, DRIVE_APPDATA_SCOPE)) {
          reject(new Error('Google Drive access was not granted, so lyrics cannot be synced.'));
          return;
        }
        const seconds = Number(response.expires_in) || 3600;
        resolve({
          token: response.access_token,
          // Refresh a minute early to avoid mid-request expiry.
          expiresAt: Date.now() + Math.max(seconds - 60, 30) * 1000,
        });
      },
      error_callback: (error) => {
        reject(
          new Error(
            error.type === 'popup_closed'
              ? 'Google sign-in was closed before finishing.'
              : error.message || 'Google sign-in failed'
          )
        );
      },
    });
    client.requestAccessToken({ prompt });
  });
}

export function revokeDriveAccessToken(token: string): void {
  window.google?.accounts?.oauth2?.revoke(token);
}
