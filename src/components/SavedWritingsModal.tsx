import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Cloud,
  LogOut,
  RefreshCw,
  Download,
  FileCode2,
  FolderOpen,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SavedWriting } from '../phonetics/storage';
import type { DriveSyncState } from '../cloud/useDriveSync';
import { IN_DISCORD } from '../discord/launch';
import { isUseWordsLine } from '../freestyle/useWords';
import { describeSyncStatus } from './CloudSyncButton';

interface SavedWritingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  savedWritings: SavedWriting[];
  activeSavedId: string | null;
  suggestedTitle: string;
  currentWordCount: number;
  currentHighlightGroupCount: number;
  onSaveAsNew: (title: string) => void;
  onUpdateActive: (title: string) => void;
  onOpenWriting: (writing: SavedWriting) => void;
  /** False on the shared pad, where opening one would replace everyone's lyrics. */
  canOpenWriting: boolean;
  onRenameWriting: (id: string, title: string) => void;
  onDeleteWriting: (id: string) => void;
  /** Resolves to true when the export was copied instead of downloaded. */
  onExportWritingJson: (writing: SavedWriting) => Promise<boolean>;
  onExportCurrentHtml: () => void;
  onImportJson: (rawJson: string) => boolean;
  cloudSync: DriveSyncState;
}

export function SavedWritingsModal({
  isOpen,
  onClose,
  savedWritings,
  activeSavedId,
  suggestedTitle,
  currentWordCount,
  currentHighlightGroupCount,
  onSaveAsNew,
  onUpdateActive,
  onOpenWriting,
  canOpenWriting,
  onRenameWriting,
  onDeleteWriting,
  onExportWritingJson,
  onExportCurrentHtml,
  onImportJson,
  cloudSync,
}: SavedWritingsModalProps) {
  const activeWriting =
    savedWritings.find((w) => w.id === activeSavedId) ?? null;

  // Null until someone types, so a new suggestion never replaces a typed name
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const titleInput = typedTitle ?? activeWriting?.title ?? suggestedTitle;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedExportId, setCopiedExportId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const handleExportJson = async (item: SavedWriting) => {
    if (!(await onExportWritingJson(item))) return;
    setCopiedExportId(item.id);
    window.setTimeout(() => setCopiedExportId(null), 1600);
  };
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTypedTitle(null);
      setEditingId(null);
      setConfirmDeleteId(null);
      setImportError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeWriting) {
      onUpdateActive(titleInput);
      setTypedTitle(null);
    } else {
      onSaveAsNew(titleInput);
      // A copy of the shared pad does not become the open writing, so its name stays
      if (canOpenWriting) setTypedTitle(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const ok = onImportJson(text);
      if (!ok) {
        setImportError('Invalid Rhymer’s Notepad writing file.');
      } else {
        setImportError(null);
      }
    } catch {
      setImportError('Could not read file.');
    }
    e.target.value = '';
  };

  const formatDate = (ts: number) => {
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
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="saved-writings-title"
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl bg-white dark:bg-[#12151C] border border-slate-200 dark:border-[#262E3D] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-[#1E2430]">
          <div>
            <h2
              id="saved-writings-title"
              className="font-display text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Saved Writings &amp; Highlights
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Save drafts with your manual highlights, cleared lines, and rhyme
              mode intact.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved writings"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Save Current Draft Form */}
        <form
          onSubmit={handleSaveSubmit}
          className="px-5 py-4 bg-slate-50/80 dark:bg-[#0F1218] border-b border-slate-200 dark:border-[#1E2430] space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="writing-title-input"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {activeWriting ? 'Active Saved Draft' : 'Save Current Draft'}
            </label>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {currentWordCount} words · {currentHighlightGroupCount} highlight
              groups
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              id="writing-title-input"
              type="text"
              value={titleInput}
              onChange={(e) => setTypedTitle(e.target.value)}
              placeholder="Enter writing title..."
              className="flex-1 px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#12151C] border border-slate-200 dark:border-[#262E3D] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            />
            <div className="flex items-center gap-2 shrink-0">
              {activeWriting ? (
                <>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 hover:opacity-90 cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Update Saved
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveAsNew(titleInput);
                      setTypedTitle(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Save Copy
                  </button>
                </>
              ) : (
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {canOpenWriting ? 'Save Writing' : 'Save a copy'}
                </button>
              )}
              {!IN_DISCORD && (
                <button
                  type="button"
                  onClick={onExportCurrentHtml}
                  title="Download current writing as a styled HTML page with highlights"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Export HTML
                </button>
              )}
            </div>
          </div>
        </form>

        {/* Google Drive Sync */}
        {cloudSync.status !== 'unconfigured' && (
          <div
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-5 py-3 border-b border-slate-200 dark:border-[#1E2430]"
            data-testid="drive-sync-panel"
          >
            <div className="min-w-0 flex items-start gap-2">
              <Cloud
                className="w-4 h-4 mt-0.5 shrink-0 text-slate-400"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Google Drive sync
                </p>
                <p
                  className={`text-xs ${
                    cloudSync.status === 'error' ||
                    cloudSync.status === 'needs-auth' ||
                    (cloudSync.status === 'disconnected' && cloudSync.error)
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                  data-testid="drive-sync-status"
                >
                  {cloudSync.status === 'disconnected' && cloudSync.error
                    ? cloudSync.error
                    : cloudSync.status === 'disconnected'
                    ? 'Keep saved writings in sync on all your devices. Stored privately in your Drive’s app data.'
                    : cloudSync.status === 'error' && cloudSync.error
                      ? cloudSync.error
                      : describeSyncStatus(cloudSync)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {cloudSync.status === 'disconnected' ||
              cloudSync.status === 'connecting' ? (
                <button
                  type="button"
                  onClick={cloudSync.connect}
                  disabled={cloudSync.status === 'connecting'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  Connect Google Drive
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={cloudSync.syncNow}
                    disabled={
                      cloudSync.status === 'syncing' ||
                      cloudSync.status === 'offline'
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2430] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        cloudSync.status === 'syncing' ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    {cloudSync.status === 'needs-auth' ? 'Reconnect' : 'Sync Now'}
                  </button>
                  <button
                    type="button"
                    onClick={cloudSync.disconnect}
                    title="Stop syncing on this device. Your lyrics stay on this device and in Drive."
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Disconnect
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Saved List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
          {savedWritings.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No saved writings yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Click Save Writing above to store your current lyrics together
                with your custom highlights and cleared sections.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2430]">
              {savedWritings.map((item) => {
                const isActive = item.id === activeSavedId;
                const isRenaming = editingId === item.id;
                const isConfirmingDelete = confirmDeleteId === item.id;
                const lineCount = item.lyrics
                  .split(/\r?\n/)
                  .filter((l) => l.trim().length > 0 && !isUseWordsLine(l)).length;

                return (
                  <div
                    key={item.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            onRenameWriting(item.id, editingTitle);
                            if (isActive) setTypedTitle(null);
                            setEditingId(null);
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            aria-label="Rename saved writing"
                            autoFocus
                            className="flex-1 px-2.5 py-1 text-xs rounded-md bg-white dark:bg-[#0F1218] border border-slate-300 dark:border-[#2A3344] text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="submit"
                            className="px-2.5 py-1 text-xs font-medium rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950 cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </span>
                          {isActive && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                              Open
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {lineCount} {lineCount === 1 ? 'line' : 'lines'} ·{' '}
                        {item.manualHighlights.length} custom{' '}
                        {item.manualHighlights.length === 1
                          ? 'highlight'
                          : 'highlights'}
                        {!item.autoHighlightsEnabled ? ' · Auto muted' : ''} ·{' '}
                        {formatDate(item.updatedAt)}
                      </p>
                    </div>

                    {/* The hidden buttons keep their space, so Cancel lands where the bin was */}
                    <div className="relative shrink-0 self-start sm:self-auto">
                      <div
                        className={`flex items-center gap-1.5 ${isConfirmingDelete ? 'invisible' : ''}`}
                      >
                        <button
                          type="button"
                          disabled={!canOpenWriting}
                          title={canOpenWriting ? undefined : 'Go back to your own pad to open this'}
                          onClick={() => {
                            onOpenWriting(item);
                            onClose();
                          }}
                          aria-label={`Open ${item.title}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                          Open
                        </button>

                        <button
                          type="button"
                          onClick={() => handleExportJson(item)}
                          aria-label={`${IN_DISCORD ? 'Copy' : 'Export'} ${item.title} as JSON`}
                          title={
                            IN_DISCORD
                              ? 'Copy as JSON, with highlights, to paste into a .json file'
                              : 'Export portable file with highlights'
                          }
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer"
                        >
                          {copiedExportId === item.id ? (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : IN_DISCORD ? (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setEditingId(item.id);
                            setEditingTitle(item.title);
                          }}
                          aria-label={`Rename ${item.title}`}
                          title="Rename"
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label={`Delete ${item.title}`}
                          title="Delete"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      {isConfirmingDelete && (
                        <div className="absolute inset-0 flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteWriting(item.id);
                            }}
                            aria-label={`Delete ${item.title} for good`}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            autoFocus
                            onClick={() => setConfirmDeleteId(null)}
                            aria-label={`Cancel deleting ${item.title}`}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Import Backup */}
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-slate-200 dark:border-[#1E2430] bg-slate-50/60 dark:bg-[#0F1218]">
          <div className="text-xs text-rose-600 dark:text-rose-400">
            {importError ?? ''}
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Import JSON Backup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
