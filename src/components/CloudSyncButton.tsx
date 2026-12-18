import {
  Cloud,
  CloudCheck,
  CloudOff,
  CloudUpload,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import type { DriveSyncState, DriveSyncStatus } from '../cloud/useDriveSync';

export function formatSyncTime(ts: number | null): string {
  if (!ts) return 'never';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function describeSyncStatus(sync: DriveSyncState): string {
  switch (sync.status) {
    case 'unconfigured':
      return 'Google Drive sync is not set up for this build (missing VITE_GOOGLE_CLIENT_ID).';
    case 'disconnected':
      return 'Not connected. Saved writings stay on this device only.';
    case 'connecting':
      return 'Waiting for Google sign-in…';
    case 'syncing':
      return 'Syncing with Google Drive…';
    case 'synced':
      return `Up to date · last synced ${formatSyncTime(sync.lastSyncedAt)}`;
    case 'pending':
      return 'Changes will sync in a moment.';
    case 'offline':
      return 'Offline. Changes are kept on this device and sync when you reconnect.';
    case 'needs-auth':
      return sync.error ?? 'Google sign-in expired. Reconnect to keep syncing.';
    case 'error':
      return sync.error ?? 'Sync failed.';
  }
}

const LABELS: Record<DriveSyncStatus, string> = {
  unconfigured: 'Sync',
  disconnected: 'Sync',
  connecting: 'Connecting',
  syncing: 'Syncing',
  synced: 'Synced',
  pending: 'Syncing',
  offline: 'Offline',
  'needs-auth': 'Reconnect',
  error: 'Sync error',
};

function StatusIcon({ status }: { status: DriveSyncStatus }) {
  const cls = 'w-3.5 h-3.5';
  switch (status) {
    case 'synced':
      return <CloudCheck className={`${cls} text-emerald-500`} aria-hidden="true" />;
    case 'syncing':
    case 'connecting':
      return <RefreshCw className={`${cls} animate-spin`} aria-hidden="true" />;
    case 'pending':
      return <CloudUpload className={cls} aria-hidden="true" />;
    case 'offline':
      return <CloudOff className={`${cls} text-slate-400`} aria-hidden="true" />;
    case 'needs-auth':
    case 'error':
      return <TriangleAlert className={`${cls} text-amber-500`} aria-hidden="true" />;
    default:
      return <Cloud className={cls} aria-hidden="true" />;
  }
}

interface CloudSyncButtonProps {
  sync: DriveSyncState;
}

/** Compact header control: connect, reconnect, or sync now. */
export function CloudSyncButton({ sync }: CloudSyncButtonProps) {
  if (sync.status === 'unconfigured') return null;

  const busy = sync.status === 'syncing' || sync.status === 'connecting';
  const onClick = () => {
    if (sync.status === 'disconnected') sync.connect();
    else sync.syncNow();
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || sync.status === 'offline'}
      title={
        sync.status === 'disconnected'
          ? 'Sync saved writings across devices with Google Drive'
          : describeSyncStatus(sync)
      }
      aria-label={`Google Drive sync: ${describeSyncStatus(sync)}`}
      data-testid="cloud-sync-button"
      data-status={sync.status}
      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2430] disabled:opacity-60 disabled:cursor-default transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      <StatusIcon status={sync.status} />
      <span className="hidden sm:inline">{LABELS[sync.status]}</span>
    </button>
  );
}
