import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getGoogleClientId,
  loadGoogleIdentity,
  requestDriveAccessToken,
  revokeDriveAccessToken,
  type AccessToken,
} from './googleAuth';
import { createDriveClient, DriveApiError, syncLibraryWithDrive } from './googleDrive';
import { libraryFingerprint, type LibrarySnapshot, type MergeResult } from './library';

export type DriveSyncStatus =
  | 'unconfigured' // no OAuth client ID was built into the app
  | 'disconnected'
  | 'connecting'
  | 'syncing'
  | 'synced'
  | 'pending' // local changes waiting for the next sync
  | 'offline'
  | 'needs-auth' // the 1-hour Google token expired; one click reconnects
  | 'error';

export interface DriveSyncState {
  status: DriveSyncStatus;
  error: string | null;
  lastSyncedAt: number | null;
  connect: () => void;
  disconnect: () => void;
  syncNow: () => void;
}

interface PersistedSyncState {
  connected: boolean;
  lastSyncedAt: number | null;
  /** Hash of the library as last written to / read from Drive. */
  lastSyncedHash: string | null;
}

const STORAGE_KEY_SYNC = 'cadence.driveSync.v1';
const SESSION_KEY_TOKEN = 'cadence.driveToken.v1';
const SYNC_DEBOUNCE_MS = 1500;
const PULL_INTERVAL_MS = 3 * 60 * 1000;
const MIN_PULL_GAP_MS = 20 * 1000;

const DISCONNECTED: PersistedSyncState = {
  connected: false,
  lastSyncedAt: null,
  lastSyncedHash: null,
};

function readPersisted(): PersistedSyncState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SYNC);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedSyncState>;
      return {
        connected: parsed.connected === true,
        lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
        lastSyncedHash: typeof parsed.lastSyncedHash === 'string' ? parsed.lastSyncedHash : null,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return DISCONNECTED;
}

function writePersisted(state: PersistedSyncState) {
  try {
    window.localStorage.setItem(STORAGE_KEY_SYNC, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

// Access tokens live only for this browser session (≈1 hour) and are never
// written to localStorage.
function readToken(): AccessToken | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY_TOKEN);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AccessToken;
    if (typeof parsed.token === 'string' && parsed.expiresAt > Date.now()) return parsed;
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeToken(token: AccessToken | null) {
  try {
    if (token) window.sessionStorage.setItem(SESSION_KEY_TOKEN, JSON.stringify(token));
    else window.sessionStorage.removeItem(SESSION_KEY_TOKEN);
  } catch {
    // Ignore storage errors
  }
}

/** Small non-cryptographic hash so we don't persist a full copy of the library. */
function hashString(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + `:${input.length}`;
}

function isTokenValid(token: AccessToken | null): token is AccessToken {
  return Boolean(token && token.expiresAt > Date.now());
}

interface UseDriveSyncOptions {
  library: LibrarySnapshot;
  online: boolean;
  /** Apply a merged library to app state. */
  onMerged: (result: MergeResult) => void;
}

export function useDriveSync({ library, online, onMerged }: UseDriveSyncOptions): DriveSyncState {
  const clientId = getGoogleClientId();

  const [persisted, setPersistedState] = useState<PersistedSyncState>(readPersisted);
  const [token, setTokenState] = useState<AccessToken | null>(readToken);
  const [phase, setPhase] = useState<'idle' | 'connecting' | 'syncing'>('idle');
  const [error, setError] = useState<string | null>(null);

  const libraryRef = useRef(library);
  libraryRef.current = library;
  const onMergedRef = useRef(onMerged);
  onMergedRef.current = onMerged;
  const persistedRef = useRef(persisted);
  const tokenRef = useRef(token);
  const inFlightRef = useRef(false);
  const rerunRef = useRef(false);
  const lastAttemptRef = useRef(0);

  const setPersisted = useCallback((next: PersistedSyncState) => {
    persistedRef.current = next;
    writePersisted(next);
    setPersistedState(next);
  }, []);

  const setToken = useCallback((next: AccessToken | null) => {
    tokenRef.current = next;
    writeToken(next);
    setTokenState(next);
  }, []);

  const libraryHash = useMemo(() => hashString(libraryFingerprint(library)), [library]);
  const dirty = persisted.connected && libraryHash !== persisted.lastSyncedHash;

  const runSync = useCallback(async (): Promise<void> => {
    if (!persistedRef.current.connected) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const activeToken = tokenRef.current;
    if (!isTokenValid(activeToken)) {
      if (activeToken) setToken(null);
      return;
    }
    if (inFlightRef.current) {
      rerunRef.current = true;
      return;
    }

    inFlightRef.current = true;
    lastAttemptRef.current = Date.now();
    setPhase('syncing');
    try {
      const client = createDriveClient(() => activeToken.token);
      const result = await syncLibraryWithDrive(client, libraryRef.current);
      onMergedRef.current(result);
      setError(null);
      setPersisted({
        connected: true,
        lastSyncedAt: Date.now(),
        lastSyncedHash: hashString(libraryFingerprint(result)),
      });
    } catch (err) {
      if (err instanceof DriveApiError && (err.status === 401 || err.status === 403)) {
        // Token expired or access revoked: ask the user to reconnect.
        setToken(null);
        setError(err.status === 403 ? err.message : null);
      } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
        // Went offline mid-sync; we'll retry when the connection returns.
      } else {
        setError(err instanceof Error ? err.message : 'Sync failed');
      }
    } finally {
      inFlightRef.current = false;
      setPhase('idle');
      if (rerunRef.current) {
        rerunRef.current = false;
        void runSync();
      }
    }
  }, [setPersisted, setToken]);

  const connect = useCallback(() => {
    if (!clientId) return;
    setPhase('connecting');
    setError(null);
    requestDriveAccessToken(clientId)
      .then((granted) => {
        setToken(granted);
        setPersisted({ ...persistedRef.current, connected: true });
        setPhase('idle');
        return runSync();
      })
      .catch((err) => {
        setPhase('idle');
        setError(err instanceof Error ? err.message : 'Google sign-in failed');
      });
  }, [clientId, runSync, setPersisted, setToken]);

  const disconnect = useCallback(() => {
    const current = tokenRef.current;
    if (current) revokeDriveAccessToken(current.token);
    setToken(null);
    setPersisted(DISCONNECTED);
    setError(null);
  }, [setPersisted, setToken]);

  const syncNow = useCallback(() => {
    if (!isTokenValid(tokenRef.current)) {
      connect();
      return;
    }
    void runSync();
  }, [connect, runSync]);

  const tokenValid = isTokenValid(token);

  // Preload Google's sign-in script so the consent popup opens straight from
  // the click (popup blockers reject popups opened after a slow load).
  useEffect(() => {
    if (clientId && online) {
      loadGoogleIdentity().catch(() => {
        // Retried on demand when the user clicks connect.
      });
    }
  }, [clientId, online]);

  // Forget the token when it expires so the UI shows "Reconnect".
  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(
      () => setToken(null),
      Math.max(token.expiresAt - Date.now(), 0)
    );
    return () => window.clearTimeout(timer);
  }, [token, setToken]);

  // Push local changes shortly after they happen.
  useEffect(() => {
    if (!dirty || !tokenValid || !online) return;
    const timer = window.setTimeout(() => void runSync(), SYNC_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [dirty, tokenValid, online, libraryHash, runSync]);

  // Pull changes from other devices: on reconnect, when the tab regains focus,
  // and periodically while it is visible.
  useEffect(() => {
    if (!persisted.connected || !tokenValid || !online) return;

    const pull = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastAttemptRef.current < MIN_PULL_GAP_MS) return;
      void runSync();
    };

    pull();
    document.addEventListener('visibilitychange', pull);
    window.addEventListener('focus', pull);
    const interval = window.setInterval(pull, PULL_INTERVAL_MS);
    return () => {
      document.removeEventListener('visibilitychange', pull);
      window.removeEventListener('focus', pull);
      window.clearInterval(interval);
    };
  }, [persisted.connected, tokenValid, online, runSync]);

  let status: DriveSyncStatus;
  if (!clientId) status = 'unconfigured';
  else if (phase === 'connecting') status = 'connecting';
  else if (!persisted.connected) status = 'disconnected';
  else if (phase === 'syncing') status = 'syncing';
  else if (!online) status = 'offline';
  else if (!tokenValid) status = 'needs-auth';
  else if (error) status = 'error';
  else if (dirty) status = 'pending';
  else status = 'synced';

  return {
    status,
    error,
    lastSyncedAt: persisted.lastSyncedAt,
    connect,
    disconnect,
    syncNow,
  };
}
