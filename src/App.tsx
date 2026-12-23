import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Eraser,
  FolderHeart,
  Highlighter,
  Moon,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  WifiOff,
  SlidersHorizontal,
} from 'lucide-react';
import { useKeyboardOpen } from './hooks/useKeyboardOpen';
import { BeatPlayerBar } from './components/BeatPlayerBar';
import { FreestylePanel } from './components/FreestylePanel';
import { copyText } from './platform/clipboard';
import { IN_DISCORD } from './discord/launch';
import { AppFooter } from './components/AppFooter';
import { CloudSyncButton } from './components/CloudSyncButton';
import { LegalDialog } from './components/LegalDialog';
import { pageFromHash, type LegalPage } from './legal/config';
import {
  LyricMonacoEditor,
  type LyricMonacoHandle,
} from './components/LyricMonacoEditor';
import {
  RhymeInspector,
  type InspectorTab,
} from './components/RhymeInspector';
import { SavedWritingsModal } from './components/SavedWritingsModal';
import { UnsavedLyricsDialog } from './components/UnsavedLyricsDialog';
import {
  addManualHighlightSpans,
  applyHighlightOverrides,
  getLineTargetSpans,
  getSectionForLine,
  getTargetHighlightState,
  parseLyricSections,
  removeHighlightsAtSpans,
  suppressGroupHighlights,
  type TargetHighlightInput,
} from './phonetics/overrides';
import { RHYME_PALETTE } from './phonetics/palette';
import {
  deleteSavedWriting,
  parseImportedWriting,
  renameSavedWriting,
  renderHighlightedHtml,
  serializeWritingExport,
  suggestWritingTitle,
  upsertSavedWriting,
  type SavedWriting,
} from './phonetics/storage';
import { useAsyncPhonetics } from './phonetics/useAsyncPhonetics';
import {
  sanitizeRhymeSettings,
  type AdvancedRhymeSettings,
} from './phonetics/rhymePattern';
import {
  mergeLibraries,
  type DeletedWritings,
  type MergeResult,
} from './cloud/library';
import { useDriveSync } from './cloud/useDriveSync';
import { useOnlineStatus } from './offline/useOnlineStatus';
import { SharedPadBar } from './shared/SharedPadBar';
import { useSharedPad } from './shared/useSharedPad';
import type {
  HighlightSpan,
  ManualHighlight,
  RhymeGroup,
  RhymeMode,
  WordToken,
} from './phonetics/types';

type HighlightScope = 'selection' | 'line' | 'section';

const RHYME_MODES: Array<{ id: RhymeMode; label: string }> = [
  { id: 'internal', label: 'Internal & Multi' },
  { id: 'end', label: 'End Rhymes' },
  { id: 'assonance', label: 'Assonance' },
];

const HIGHLIGHT_SCOPES: Array<{ id: HighlightScope; label: string }> = [
  { id: 'selection', label: 'Word' },
  { id: 'line', label: 'Line' },
  { id: 'section', label: 'Section' },
];

/** Everything on the private page, set aside while the shared pad is open. */
interface PrivatePage {
  lyrics: string;
  mode: RhymeMode;
  filterStopwords: boolean;
  autoHighlightsEnabled: boolean;
  manualHighlights: ManualHighlight[];
  suppressedHighlights: HighlightSpan[];
  activeSavedId: string | null;
}

/** What to do once unsaved lyrics are dealt with. */
type NextPage = { kind: 'new' } | { kind: 'open'; id: string };

const STORAGE_KEY_LYRICS = 'cadence.lyrics.v1';
const STORAGE_KEY_THEME = 'cadence.theme.v1';
const STORAGE_KEY_RHYME_SETTINGS = 'cadence.rhymeSettings.v2';
const STORAGE_KEY_FONT_SIZE = 'cadence.editorFontSize';
const FONT_SIZES = [12, 13, 14, 15, 16, 18, 20, 22, 24, 28];
const DEFAULT_FONT_SIZE = 15;
const STORAGE_KEY_MANUAL = 'cadence.manualHighlights.v1';
const STORAGE_KEY_SUPPRESSED = 'cadence.suppressedHighlights.v1';
const STORAGE_KEY_AUTO = 'cadence.autoHighlights.v1';
const STORAGE_KEY_SAVED_WRITINGS = 'cadence.savedWritings.v1';
const STORAGE_KEY_ACTIVE_SAVED_ID = 'cadence.activeSavedId.v1';
const STORAGE_KEY_DELETED_WRITINGS = 'cadence.deletedWritings.v1';

function slugifyFilename(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'cadence-lyrics';
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY_THEME);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'dark';
  });

  const [lyrics, setLyrics] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY_LYRICS);
      if (saved !== null) return saved;
    } catch {
      // Ignore storage errors
    }
    return '';
  });
  const [lyricsVersion, setLyricsVersion] = useState(0);

  const [autoHighlightsEnabled, setAutoHighlightsEnabled] = useState<boolean>(
    () => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY_AUTO);
        if (raw === 'false') return false;
      } catch {
        // Ignore storage errors
      }
      return true;
    }
  );

  const [manualHighlights, setManualHighlights] = useState<ManualHighlight[]>(
    () => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY_MANUAL);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // Ignore storage errors
      }
      return [];
    }
  );

  const [suppressedHighlights, setSuppressedHighlights] = useState<
    HighlightSpan[]
  >(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_SUPPRESSED);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [savedWritings, setSavedWritings] = useState<SavedWriting[]>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_SAVED_WRITINGS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  // Tombstones for deleted writings, so deletions propagate through cloud sync.
  const [deletedWritings, setDeletedWritings] = useState<DeletedWritings>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_DELETED_WRITINGS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as DeletedWritings;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });

  const [activeSavedId, setActiveSavedId] = useState<string | null>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_ACTIVE_SAVED_ID);
      return raw || null;
    } catch {
      return null;
    }
  });

  const [mode, setMode] = useState<RhymeMode>('internal');
  const [filterStopwords, setFilterStopwords] = useState(true);
  const [showSyllableMargins, setShowSyllableMargins] = useState(true);
  const [focusedGroupId, setFocusedGroupId] = useState<string | null>(null);
  const [activeToken, setActiveToken] = useState<WordToken | null>(null);
  const [targetSpans, setTargetSpans] = useState<TargetHighlightInput[]>([]);
  const [highlightScope, setHighlightScope] =
    useState<HighlightScope>('selection');
  const [cursorLineNumber, setCursorLineNumber] = useState(1);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('families');
  const [searchQuery, setSearchQuery] = useState('');
  const [rhymeSettings, setRhymeSettings] = useState<AdvancedRhymeSettings>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_RHYME_SETTINGS);
      return sanitizeRhymeSettings(raw ? JSON.parse(raw) : null);
    } catch {
      return sanitizeRhymeSettings(null);
    }
  });
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  // Phones only: rhyme modes, text size, beats and prompts are tucked away
  const [areToolsOpen, setAreToolsOpen] = useState(false);
  const keyboardHeight = useKeyboardOpen();
  const [editorFontSize, setEditorFontSize] = useState<number>(() => {
    try {
      const n = Number(window.localStorage.getItem(STORAGE_KEY_FONT_SIZE));
      return FONT_SIZES.includes(n) ? n : DEFAULT_FONT_SIZE;
    } catch {
      return DEFAULT_FONT_SIZE;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_FONT_SIZE, String(editorFontSize));
    } catch {
      // Ignore storage errors
    }
  }, [editorFontSize]);
  const stepFontSize = (dir: 1 | -1) =>
    setEditorFontSize((cur) => {
      const i = FONT_SIZES.indexOf(cur);
      const next = FONT_SIZES[Math.min(FONT_SIZES.length - 1, Math.max(0, (i < 0 ? 3 : i) + dir))];
      return next;
    });
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [isSavedModalOpen, setIsSavedModalOpen] = useState(false);
  // Set while asking what to do with lyrics that were never saved
  const [askedNextPage, setAskedNextPage] = useState<NextPage | null>(null);
  const [justSavedBanner, setJustSavedBanner] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPage | null>(() =>
    pageFromHash(window.location.hash)
  );

  // Legal pages are linkable (e.g. /#privacy), so they can be used as the
  // privacy-policy and terms URLs on Google's consent screen.
  useEffect(() => {
    const onHashChange = () => setLegalPage(pageFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openLegal = useCallback((page: LegalPage) => {
    setLegalPage(page);
    window.history.replaceState(null, '', `#${page}`);
  }, []);

  const closeLegal = useCallback(() => {
    setLegalPage(null);
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search
    );
  }, []);

  const editorRef = useRef<LyricMonacoHandle | null>(null);

  const isOnline = useOnlineStatus();

  const {
    isReady,
    isAnalyzing,
    dictionarySource,
    dictionaryWarning,
    dictionarySize,
    analysis,
    searchResults,
    isSearching,
    error,
    analyze,
    searchRhymes,
  } = useAsyncPhonetics();

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_RHYME_SETTINGS, JSON.stringify(rhymeSettings));
    } catch {
      // Ignore storage errors
    }
  }, [rhymeSettings]);

  // Which pronunciations of each searched word the finder matches, by word.
  const [pronunciationPicks, setPronunciationPicks] = useState<Record<string, number[]>>({});

  const submitRhymeSearch = useCallback(
    (query: string) => searchRhymes(query, rhymeSettings, pronunciationPicks),
    [searchRhymes, rhymeSettings, pronunciationPicks]
  );

  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;
  const handlePronunciationsChange = useCallback((word: string, used: number[]) => {
    setPronunciationPicks((picks) => ({ ...picks, [word.toLowerCase()]: used }));
  }, []);

  // Re-run the current search whenever the rhyme settings change
  useEffect(() => {
    if (isReady && searchQueryRef.current.trim()) {
      searchRhymes(searchQueryRef.current, rhymeSettings, pronunciationPicks);
    }
  }, [rhymeSettings, isReady, searchRhymes, pronunciationPicks]);

  const sections = useMemo(() => parseLyricSections(lyrics), [lyrics]);
  const currentSection = useMemo(
    () => getSectionForLine(sections, cursorLineNumber),
    [sections, cursorLineNumber]
  );

  const effectiveTargetSpans = useMemo<TargetHighlightInput[]>(() => {
    if (highlightScope === 'line') {
      return getLineTargetSpans(lyrics, cursorLineNumber);
    }
    if (highlightScope === 'section') {
      return currentSection?.spans ?? [];
    }
    return targetSpans;
  }, [highlightScope, lyrics, cursorLineNumber, currentSection, targetSpans]);

  const mergedAnalysis = useMemo(
    () =>
      applyHighlightOverrides(
        analysis,
        manualHighlights,
        suppressedHighlights,
        autoHighlightsEnabled
      ),
    [analysis, manualHighlights, suppressedHighlights, autoHighlightsEnabled]
  );

  const targetHighlightState = useMemo(
    () =>
      getTargetHighlightState(
        mergedAnalysis,
        manualHighlights,
        effectiveTargetSpans
      ),
    [mergedAnalysis, manualHighlights, effectiveTargetSpans]
  );

  const activeSavedWriting = useMemo(
    () => savedWritings.find((w) => w.id === activeSavedId) ?? null,
    [savedWritings, activeSavedId]
  );

  // Latest library state for merging cloud results without stale closures.
  const savedWritingsRef = useRef(savedWritings);
  savedWritingsRef.current = savedWritings;
  const deletedWritingsRef = useRef(deletedWritings);
  deletedWritingsRef.current = deletedWritings;
  const activeSavedIdRef = useRef(activeSavedId);
  activeSavedIdRef.current = activeSavedId;

  const cloudLibrary = useMemo(
    () => ({ writings: savedWritings, deleted: deletedWritings }),
    [savedWritings, deletedWritings]
  );

  // Apply a library merged with Google Drive. It is merged again with the
  // current state so edits made while the sync was in flight are kept.
  const applyCloudMerge = useCallback((result: MergeResult) => {
    const merged = mergeLibraries(
      { writings: savedWritingsRef.current, deleted: deletedWritingsRef.current },
      { writings: result.writings, deleted: result.deleted }
    );
    if (!merged.localChanged) return;

    savedWritingsRef.current = merged.writings;
    deletedWritingsRef.current = merged.deleted;
    setSavedWritings(merged.writings);
    setDeletedWritings(merged.deleted);

    const activeId = activeSavedIdRef.current;
    if (!activeId) return;
    if (merged.removedIds.includes(activeId)) {
      // Deleted on another device: keep the text here as an unsaved draft.
      setActiveSavedId(null);
      return;
    }
    if (merged.remoteWonIds.includes(activeId)) {
      // Edited more recently on another device: show that version.
      const writing = merged.writings.find((w) => w.id === activeId);
      if (!writing) return;
      setFocusedGroupId(null);
      setMode(writing.mode);
      setFilterStopwords(writing.filterStopwords);
      setAutoHighlightsEnabled(writing.autoHighlightsEnabled);
      setManualHighlights(writing.manualHighlights);
      setSuppressedHighlights(writing.suppressedHighlights);
      setLyrics(writing.lyrics);
      setLyricsVersion((v) => v + 1);
    }
  }, []);

  const cloudSync = useDriveSync({
    library: cloudLibrary,
    online: isOnline,
    onMerged: applyCloudMerge,
  });

  const privatePage: PrivatePage = {
    lyrics,
    mode,
    filterStopwords,
    autoHighlightsEnabled,
    manualHighlights,
    suppressedHighlights,
    activeSavedId,
  };
  const privatePageRef = useRef(privatePage);
  const setAsideRef = useRef<PrivatePage | null>(null);

  const sharedPad = useSharedPad({
    onEnter: (sharedLyrics) => {
      setAsideRef.current = privatePageRef.current;
      setAskedNextPage(null);
      setActiveSavedId(null);
      setFocusedGroupId(null);
      setAutoHighlightsEnabled(true);
      setManualHighlights([]);
      setSuppressedHighlights([]);
      setLyrics(sharedLyrics);
      setLyricsVersion((v) => v + 1);
    },
    onExit: () => {
      const page = setAsideRef.current;
      setAsideRef.current = null;
      if (!page) return;
      // The open writing may have been deleted from the library in the meantime
      const stillSaved = savedWritingsRef.current.some((w) => w.id === page.activeSavedId);
      setActiveSavedId(stillSaved ? page.activeSavedId : null);
      setFocusedGroupId(null);
      setMode(page.mode);
      setFilterStopwords(page.filterStopwords);
      setAutoHighlightsEnabled(page.autoHighlightsEnabled);
      setManualHighlights(page.manualHighlights);
      setSuppressedHighlights(page.suppressedHighlights);
      setLyrics(page.lyrics);
      setLyricsVersion((v) => v + 1);
    },
  });
  /** While true, nothing on screen may be saved over the private page. */
  const isShared = sharedPad.session !== null;
  if (!isShared) privatePageRef.current = privatePage;

  // Sync HTML .dark class and persist theme
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(STORAGE_KEY_THEME, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Persist user highlight overrides & auto-highlight flag
  useEffect(() => {
    if (isShared) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY_MANUAL,
        JSON.stringify(manualHighlights)
      );
      window.localStorage.setItem(
        STORAGE_KEY_SUPPRESSED,
        JSON.stringify(suppressedHighlights)
      );
      window.localStorage.setItem(
        STORAGE_KEY_AUTO,
        autoHighlightsEnabled ? 'true' : 'false'
      );
    } catch {
      // Ignore storage errors
    }
  }, [isShared, manualHighlights, suppressedHighlights, autoHighlightsEnabled]);

  // Persist Saved Writings library & active ID
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY_SAVED_WRITINGS,
        JSON.stringify(savedWritings)
      );
      window.localStorage.setItem(
        STORAGE_KEY_DELETED_WRITINGS,
        JSON.stringify(deletedWritings)
      );
      if (isShared) return;
      if (activeSavedId) {
        window.localStorage.setItem(STORAGE_KEY_ACTIVE_SAVED_ID, activeSavedId);
      } else {
        window.localStorage.removeItem(STORAGE_KEY_ACTIVE_SAVED_ID);
      }
    } catch {
      // Ignore storage errors
    }
  }, [isShared, savedWritings, deletedWritings, activeSavedId]);

  // Auto-sync live edits into the active saved writing when open
  useEffect(() => {
    if (isShared || !activeSavedId) return;
    setSavedWritings((prev) => {
      const current = prev.find((w) => w.id === activeSavedId);
      if (!current) return prev;
      const unchanged =
        current.lyrics === lyrics &&
        current.mode === mode &&
        current.filterStopwords === filterStopwords &&
        current.autoHighlightsEnabled === autoHighlightsEnabled &&
        JSON.stringify(current.manualHighlights) ===
          JSON.stringify(manualHighlights) &&
        JSON.stringify(current.suppressedHighlights) ===
          JSON.stringify(suppressedHighlights);
      if (unchanged) return prev;

      return upsertSavedWriting(prev, {
        id: current.id,
        title: current.title,
        lyrics,
        mode,
        filterStopwords,
        autoHighlightsEnabled,
        manualHighlights,
        suppressedHighlights,
      }).list;
    });
  }, [
    isShared,
    activeSavedId,
    lyrics,
    mode,
    filterStopwords,
    autoHighlightsEnabled,
    manualHighlights,
    suppressedHighlights,
  ]);

  // Trigger asynchronous phonetic analysis whenever lyrics or analysis parameters change
  useEffect(() => {
    analyze(lyrics, mode, filterStopwords);
    if (isShared) return;
    try {
      window.localStorage.setItem(STORAGE_KEY_LYRICS, lyrics);
    } catch {
      // Ignore storage errors
    }
  }, [isShared, lyrics, mode, filterStopwords, analyze]);

  // Clear focused rhyme family if it no longer exists in the updated analysis
  useEffect(() => {
    if (
      focusedGroupId &&
      mergedAnalysis &&
      !mergedAnalysis.rhymeGroups.some((g) => g.id === focusedGroupId)
    ) {
      setFocusedGroupId(null);
    }
  }, [mergedAnalysis, focusedGroupId]);

  const goToPage = (next: NextPage) => {
    if (next.kind === 'open') {
      // It may have been deleted while the question was on screen
      const writing = savedWritingsRef.current.find((w) => w.id === next.id);
      if (!writing) return;
      setActiveSavedId(writing.id);
      setMode(writing.mode);
      setFilterStopwords(writing.filterStopwords);
      setAutoHighlightsEnabled(writing.autoHighlightsEnabled);
      setManualHighlights(writing.manualHighlights);
      setSuppressedHighlights(writing.suppressedHighlights);
      setLyrics(writing.lyrics);
    } else {
      setActiveSavedId(null);
      setAutoHighlightsEnabled(true);
      setManualHighlights([]);
      setSuppressedHighlights([]);
      setLyrics('');
    }
    setFocusedGroupId(null);
    setLyricsVersion((v) => v + 1);
    editorRef.current?.focus();
  };

  /** Goes to another page, but asks first if that would lose unsaved lyrics. */
  const requestPage = (next: NextPage) => {
    if (isShared) return;
    if (lyrics.trim() && !activeSavedWriting) setAskedNextPage(next);
    else goToPage(next);
  };

  const handleSaveFirst = () => {
    if (!askedNextPage) return;
    setAskedNextPage(null);
    handleSaveAsNew(suggestedTitle);
    goToPage(askedNextPage);
  };

  const handleDiscardLyrics = () => {
    if (!askedNextPage) return;
    setAskedNextPage(null);
    goToPage(askedNextPage);
  };

  const handleKeepWriting = useCallback(() => {
    setAskedNextPage(null);
    editorRef.current?.focus();
  }, []);

  const handleLyricsChange = (next: string) => {
    setLyrics(next);
  };

  const handleCopyLyrics = async () => {
    if (!lyrics.trim()) return;
    if (!(await copyText(lyrics))) return;
    setCopiedLyrics(true);
    window.setTimeout(() => setCopiedLyrics(false), 1600);
  };

  const handleToggleFocusGroup = (groupId: string) => {
    setFocusedGroupId((prev) => (prev === groupId ? null : groupId));
  };

  const handleCursorInfoChange = useCallback(
    (lineNumber: number, hasExplicitSelection: boolean) => {
      setCursorLineNumber(lineNumber);
      if (hasExplicitSelection) {
        setHighlightScope('selection');
      }
    },
    []
  );

  const handleApplyHighlightColor = (colorIndex: number) => {
    if (effectiveTargetSpans.length === 0) return;
    const next = addManualHighlightSpans(
      manualHighlights,
      suppressedHighlights,
      effectiveTargetSpans,
      colorIndex
    );
    setManualHighlights(next.manualHighlights);
    setSuppressedHighlights(next.suppressedHighlights);
    editorRef.current?.focus();
  };

  const handleRemoveSelectionHighlight = useCallback(() => {
    if (effectiveTargetSpans.length === 0) return;
    const baseGroups = analysis?.rhymeGroups ?? [];
    const next = removeHighlightsAtSpans(
      manualHighlights,
      suppressedHighlights,
      baseGroups,
      effectiveTargetSpans
    );
    setManualHighlights(next.manualHighlights);
    setSuppressedHighlights(next.suppressedHighlights);
    editorRef.current?.focus();
  }, [analysis, manualHighlights, suppressedHighlights, effectiveTargetSpans]);

  const handleRemoveTokenHighlight = (
    lineNumber: number,
    startColumn: number,
    endColumn: number,
    word: string
  ) => {
    const baseGroups = analysis?.rhymeGroups ?? [];
    const next = removeHighlightsAtSpans(
      manualHighlights,
      suppressedHighlights,
      baseGroups,
      [{ lineNumber, startColumn, endColumn, text: word }]
    );
    setManualHighlights(next.manualHighlights);
    setSuppressedHighlights(next.suppressedHighlights);
  };

  const handleRemoveGroupHighlights = (group: RhymeGroup) => {
    const next = suppressGroupHighlights(
      manualHighlights,
      suppressedHighlights,
      group
    );
    setManualHighlights(next.manualHighlights);
    setSuppressedHighlights(next.suppressedHighlights);
  };

  const handleClearAllHighlights = useCallback(() => {
    setManualHighlights([]);
    setSuppressedHighlights([]);
    setAutoHighlightsEnabled(false);
    setFocusedGroupId(null);
    editorRef.current?.focus();
  }, []);

  const handleRestoreAutoHighlights = () => {
    setAutoHighlightsEnabled(true);
    setSuppressedHighlights([]);
    editorRef.current?.focus();
  };

  const handleSyncOverrides = useCallback(
    (nextManual: ManualHighlight[], nextSuppressed: HighlightSpan[]) => {
      setManualHighlights(nextManual);
      setSuppressedHighlights(nextSuppressed);
    },
    []
  );

  const flashSavedIndicator = () => {
    setJustSavedBanner(true);
    window.setTimeout(() => setJustSavedBanner(false), 1800);
  };

  const handleSaveButtonClick = () => {
    if (activeSavedWriting) {
      const { list } = upsertSavedWriting(savedWritings, {
        id: activeSavedWriting.id,
        title: activeSavedWriting.title,
        lyrics,
        mode,
        filterStopwords,
        autoHighlightsEnabled,
        manualHighlights,
        suppressedHighlights,
      });
      setSavedWritings(list);
      flashSavedIndicator();
    } else {
      setIsSavedModalOpen(true);
    }
  };

  const handleSaveAsNew = (title: string) => {
    const { list, saved } = upsertSavedWriting(savedWritings, {
      title,
      lyrics,
      mode,
      filterStopwords,
      autoHighlightsEnabled,
      manualHighlights,
      suppressedHighlights,
    });
    setSavedWritings(list);
    // A copy of the shared pad must not follow what others type next
    if (!isShared) setActiveSavedId(saved.id);
    flashSavedIndicator();
  };

  const handleUpdateActive = (title: string) => {
    if (!activeSavedId) {
      handleSaveAsNew(title);
      return;
    }
    const { list, saved } = upsertSavedWriting(savedWritings, {
      id: activeSavedId,
      title,
      lyrics,
      mode,
      filterStopwords,
      autoHighlightsEnabled,
      manualHighlights,
      suppressedHighlights,
    });
    setSavedWritings(list);
    setActiveSavedId(saved.id);
    flashSavedIndicator();
  };

  const handleRenameWriting = (id: string, nextTitle: string) => {
    setSavedWritings((prev) => renameSavedWriting(prev, id, nextTitle));
  };

  const handleDeleteWriting = (id: string) => {
    setSavedWritings((prev) => deleteSavedWriting(prev, id));
    setDeletedWritings((prev) => ({ ...prev, [id]: Date.now() }));
    if (activeSavedId === id) {
      setActiveSavedId(null);
    }
  };

  /** Resolves to true when the export was copied instead of downloaded. */
  const handleExportWritingJson = async (writing: SavedWriting): Promise<boolean> => {
    const content = serializeWritingExport(writing);
    // File downloads are not dependable inside Discord's frame
    if (IN_DISCORD) return copyText(content);
    downloadTextFile(
      `${slugifyFilename(writing.title)}.cadence.json`,
      content,
      'application/json'
    );
    return false;
  };

  const handleExportCurrentHtml = () => {
    const title =
      activeSavedWriting?.title ??
      suggestWritingTitle(lyrics, savedWritings.length);
    const html = renderHighlightedHtml(title, lyrics, mergedAnalysis);
    downloadTextFile(
      `${slugifyFilename(title)}-highlights.html`,
      html,
      'text/html'
    );
  };

  const handleImportJson = (rawJson: string): boolean => {
    const parsed = parseImportedWriting(rawJson);
    if (!parsed) return false;
    setSavedWritings((prev) => [parsed, ...prev]);
    return true;
  };

  const hasCustomEdits =
    manualHighlights.length > 0 || suppressedHighlights.length > 0;
  const hasAnyHighlights =
    (mergedAnalysis?.rhymeGroups.length ?? 0) > 0 || manualHighlights.length > 0;

  const targetLabel = useMemo(() => {
    if (highlightScope === 'line') {
      return effectiveTargetSpans.length > 0
        ? `Line ${cursorLineNumber}`
        : `Line ${cursorLineNumber} (empty)`;
    }
    if (highlightScope === 'section') {
      if (!currentSection) return 'No section';
      return `${currentSection.label} · ${currentSection.spans.length}L`;
    }
    return targetSpans.length > 0
      ? targetSpans.map((s) => s.text).join(' ')
      : '';
  }, [
    highlightScope,
    effectiveTargetSpans.length,
    cursorLineNumber,
    currentSection,
    targetSpans,
  ]);

  const stats = mergedAnalysis?.stats;
  const suggestedTitle = useMemo(
    () => suggestWritingTitle(lyrics, savedWritings.length),
    [lyrics, savedWritings.length]
  );

  return (
    <div
      className={`app-shell flex flex-col h-full bg-slate-50 text-slate-900 dark:bg-[#0B0D11] dark:text-slate-100 ${
        keyboardHeight !== null ? 'is-typing' : ''
      } ${areToolsOpen ? 'tools-open' : ''}`}
      style={keyboardHeight !== null ? { maxHeight: keyboardHeight } : undefined}
    >
      {/* Top Bar: 3-zone contract */}
      <header className="hide-while-typing flex items-center justify-between gap-2 sm:gap-4 lg:gap-8 px-3 sm:px-4 lg:px-6 py-2 sm:py-3.5 bg-white dark:bg-[#0F1218] border-b border-slate-200 dark:border-[#1E2430] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              editorRef.current?.focus();
            }}
            className="font-display text-base leading-tight sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:whitespace-nowrap sm:shrink-0"
          >
            Rhymer’s Notepad
          </a>
          {!isOnline && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-slate-500/12 text-slate-600 dark:text-slate-300 border border-slate-500/25 shrink-0"
              title={
                dictionarySource === 'fallback'
                  ? 'You are offline and the rhyme dictionary has not been downloaded yet.'
                  : 'You are offline. Rhyme detection and saving keep working on this device.'
              }
              data-testid="offline-badge"
            >
              <WifiOff className="w-3 h-3" aria-hidden="true" />
              Offline
            </span>
          )}
          {activeSavedWriting && (
            <button
              type="button"
              onClick={() => setIsSavedModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-md bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 max-w-[160px] truncate cursor-pointer"
              title={`Editing saved writing: ${activeSavedWriting.title}`}
            >
              <span className="truncate">{activeSavedWriting.title}</span>
            </button>
          )}
        </div>


        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <CloudSyncButton sync={cloudSync} />

          <button
            type="button"
            onClick={() => requestPage({ kind: 'new' })}
            disabled={isShared}
            aria-label="New blank page"
            title={isShared ? 'Go back to your own pad to start a new page' : 'New blank page'}
            className="disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E2430] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
            <span className="hidden sm:inline">New</span>
          </button>

          <button
            type="button"
            onClick={handleSaveButtonClick}
            aria-label={isShared ? 'Save a copy of the shared pad' : 'Save writing'}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E2430] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {justSavedBanner ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                Saved
              </>
            ) : (
              <>
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {isShared ? 'Save a copy' : 'Save'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsSavedModalOpen(true)}
            aria-label={`Open saved writings (${savedWritings.length})`}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2430] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderHeart className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Saved</span>
            <span className="font-mono tabular-nums text-[11px] opacity-80">
              ({savedWritings.length})
            </span>
          </button>

          <button
            type="button"
            onClick={handleCopyLyrics}
            disabled={!lyrics.trim()}
            aria-label="Copy lyrics"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedLyrics ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Copy Lyrics</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAreToolsOpen((v) => !v)}
            aria-expanded={areToolsOpen}
            aria-label="Tools: rhyme modes, text size, beats and prompts"
            className={`md:hidden inline-flex items-center px-2.5 py-2 rounded-lg border transition-colors shrink-0 cursor-pointer ${
              areToolsOpen
                ? 'border-amber-500 text-amber-600 dark:text-amber-400 bg-amber-500/10'
                : 'border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Workspace Toolbar */}
      <div className="phone-tool hide-while-typing flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-4 px-4 lg:px-6 py-2.5 bg-slate-100/70 dark:bg-[#12151C] border-b border-slate-200 dark:border-[#1E2430] shrink-0">
        <div className="flex flex-wrap items-center gap-2 lg:gap-3 min-w-0">
          {/* Rhyme Mode Segmented Control */}
          <div
            className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/80 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#1E2430] max-w-full overflow-x-auto"
            role="group"
            aria-label="Rhyme Highlighting Mode"
          >
            {RHYME_MODES.map((m) => {
              const selected = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setMode(m.id)}
                  className={`px-2.5 lg:px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2430] dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Utility Toggles */}
          <button
            type="button"
            aria-pressed={showSyllableMargins}
            onClick={() => setShowSyllableMargins((v) => !v)}
            className={`px-2.5 lg:px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showSyllableMargins
                ? 'bg-white dark:bg-[#171C26] text-slate-900 dark:text-slate-100 border-slate-300 dark:border-[#2A3344]'
                : 'text-slate-500 dark:text-slate-400 border-transparent hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Syllable Margins
          </button>

          {mode !== 'end' && (
            <button
              type="button"
              aria-pressed={filterStopwords}
              onClick={() => setFilterStopwords((v) => !v)}
              className={`px-2.5 lg:px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterStopwords
                  ? 'bg-white dark:bg-[#171C26] text-slate-900 dark:text-slate-100 border-slate-300 dark:border-[#2A3344]'
                  : 'text-slate-500 dark:text-slate-400 border-transparent hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Filter Function Words
            </button>
          )}

          <div
            role="group"
            aria-label="Editor font size"
            className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-xs"
          >
            <button
              type="button"
              onClick={() => stepFontSize(-1)}
              disabled={editorFontSize === FONT_SIZES[0]}
              aria-label="Smaller text"
              title="Smaller text"
              className="px-2 py-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-35 cursor-pointer"
            >
              <span className="text-[10px] font-semibold">A</span>&minus;
            </button>
            <select
              value={editorFontSize}
              onChange={(e) => setEditorFontSize(Number(e.target.value))}
              aria-label="Font size"
              className="bg-transparent border-x border-slate-200 dark:border-[#262E3D] px-1 py-1.5 font-mono tabular-nums text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none"
            >
              {FONT_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}px
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => stepFontSize(1)}
              disabled={editorFontSize === FONT_SIZES[FONT_SIZES.length - 1]}
              aria-label="Larger text"
              title="Larger text"
              className="px-2 py-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-35 cursor-pointer"
            >
              <span className="text-sm font-semibold">A</span>+
            </button>
          </div>
        </div>

        {/* Clean Unboxed Phonetic Summary + Theme Switch */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 lg:gap-4 text-xs text-slate-600 dark:text-slate-400 min-w-0">
          {error ? (
            <span className="text-red-500 dark:text-red-400">{error}</span>
          ) : !isReady ? (
            <span>Loading CMU Dictionary...</span>
          ) : stats ? (
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums"
              data-testid="lyric-summary-stats"
              data-dictionary-source={dictionarySource ?? ''}
              title={
                dictionarySource === 'fallback'
                  ? undefined
                  : `CMU dictionary: ${dictionarySize.toLocaleString()} words, stored on this device for offline use`
              }
            >
              <span className="whitespace-nowrap">{stats.nonEmptyLineCount} lines</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{stats.wordCount} words</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{stats.totalSyllables} syl</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{stats.rhymeGroupCount} rhyme groups</span>
              {dictionarySource === 'fallback' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className="text-amber-600 dark:text-amber-400 whitespace-nowrap font-sans"
                    title={`${dictionaryWarning ?? 'Dictionary unavailable'}. Go online once to download it for offline use.`}
                  >
                    Estimated rhymes (dictionary not downloaded yet)
                  </span>
                </>
              )}
              {isAnalyzing && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-600 dark:text-amber-400 whitespace-nowrap">
                    Updating
                  </span>
                </>
              )}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={
              theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2430] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                Light
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                Dark
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Studio Split: Monaco Lyric Editor + Phonetic Inspector */}
      <main className="relative flex-1 min-h-0 flex flex-row overflow-hidden">
        <section
          aria-label="Lyric Editor"
          className="h-full flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col bg-white dark:bg-[#0F1218]"
        >
          <SharedPadBar pad={sharedPad} />
          {/* Hidden, not removed, so a beat keeps playing */}
          <div className="phone-tool hide-while-typing shrink-0">
            <BeatPlayerBar />
            <FreestylePanel shared={sharedPad.session?.prompt ?? null} />
          </div>

          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
            <LyricMonacoEditor
              ref={editorRef}
              value={lyrics}
              externalVersion={lyricsVersion}
              shared={sharedPad.session}
              onChange={handleLyricsChange}
              theme={theme}
              analysis={mergedAnalysis}
              manualHighlights={manualHighlights}
              suppressedHighlights={suppressedHighlights}
              focusedGroupId={focusedGroupId}
              showSyllableMargins={showSyllableMargins}
              fontSize={editorFontSize}
              onActiveTokenChange={setActiveToken}
              onSelectionTargetsChange={setTargetSpans}
              onCursorInfoChange={handleCursorInfoChange}
              onSyncOverrides={handleSyncOverrides}
              onRequestRemoveSelection={handleRemoveSelectionHighlight}
              onClearAllHighlights={handleClearAllHighlights}
            />
          </div>

          {/* Highlight Brush Bar: word / line / section highlighting & quick clear */}
          <div
            className="hide-while-typing flex md:flex-wrap items-center justify-between gap-3 md:gap-2 max-md:overflow-x-auto px-3 lg:px-4 py-2 bg-slate-50/95 dark:bg-[#12151C] border-t border-slate-200 dark:border-[#1E2430] shrink-0"
            role="toolbar"
            aria-label="Manual Highlight Tools"
          >
            <div className="flex items-center gap-2 min-w-0 shrink-0">
              {/* Highlight Scope Switcher: Word / Line / Section */}
              <div
                className="flex items-center gap-0.5 p-0.5 rounded-md bg-slate-200/80 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#1E2430]"
                role="group"
                aria-label="Highlight Target Scope"
              >
                {HIGHLIGHT_SCOPES.map((s) => {
                  const selected = highlightScope === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setHighlightScope(s.id)}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                        selected
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E2430] dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>

              <Highlighter
                className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block"
                aria-hidden="true"
              />
              <span
                className="text-xs text-slate-600 dark:text-slate-300 max-w-[90px] sm:max-w-[180px] truncate font-medium"
                data-testid="highlight-target-label"
              >
                {targetLabel
                  ? highlightScope === 'selection'
                    ? `"${targetLabel}"`
                    : targetLabel
                  : 'Select word to highlight'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {RHYME_PALETTE.map((color, idx) => {
                const isActive = targetHighlightState.activeColorIndex === idx;
                return (
                  <button
                    key={color.name}
                    type="button"
                    disabled={effectiveTargetSpans.length === 0}
                    aria-pressed={isActive}
                    aria-label={`Highlight ${
                      targetLabel ? targetLabel : 'selection'
                    } in ${color.name}`}
                    title={`Highlight ${highlightScope} in ${color.name}`}
                    onClick={() => handleApplyHighlightColor(idx)}
                    className={`w-4.5 h-4.5 rounded-sm transition-transform cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                      color.swatchClass
                    } ${
                      isActive
                        ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white dark:ring-offset-[#12151C] scale-110'
                        : 'hover:scale-110 opacity-85 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={!targetHighlightState.isHighlighted}
                onClick={handleRemoveSelectionHighlight}
                aria-label={`Clear highlight from ${highlightScope}`}
                title={`Clear highlight from current ${highlightScope}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-500/40 disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                Clear
              </button>

              <button
                type="button"
                disabled={!hasAnyHighlights}
                onClick={handleClearAllHighlights}
                aria-label="Clear all highlights"
                title="Clear all highlights across the entire writing"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C26] text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-500/40 disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear All
              </button>

              {(!autoHighlightsEnabled || hasCustomEdits) && (
                <button
                  type="button"
                  onClick={handleRestoreAutoHighlights}
                  aria-label="Restore automatic highlights"
                  title="Restore automatic phonetic rhyme highlighting"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Restore
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Phones: the right panel slides in over the editor */}
        {!isPanelOpen && (
          <button
            type="button"
            onClick={() => setIsPanelOpen(true)}
            aria-label="Open rhyme panel"
            className="md:hidden absolute right-0 bottom-14 z-30 inline-flex items-center gap-1 pl-2 pr-1.5 py-2 rounded-l-lg bg-amber-500 text-slate-950 text-xs font-semibold shadow-lg cursor-pointer"
          >
            <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
            Rhymes
          </button>
        )}
        {isPanelOpen && (
          <div
            className="md:hidden absolute inset-0 z-30 bg-black/40"
            onClick={() => setIsPanelOpen(false)}
            aria-hidden="true"
          />
        )}

        <div
          className={`absolute md:static inset-y-0 right-0 z-40 w-[88%] max-w-[400px] md:max-w-none md:w-[340px] lg:w-[420px] xl:w-[460px] h-full shrink-0 min-h-0 overflow-hidden shadow-2xl md:shadow-none transition-transform duration-200 md:translate-x-0 ${
            isPanelOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <RhymeInspector
            onClosePanel={() => setIsPanelOpen(false)}
            rhymeSettings={rhymeSettings}
            onRhymeSettingsChange={setRhymeSettings}
            onPronunciationsChange={handlePronunciationsChange}
            activeTab={inspectorTab}
            onTabChange={setInspectorTab}
            analysis={mergedAnalysis}
            activeToken={activeToken}
            focusedGroupId={focusedGroupId}
            onToggleFocusGroup={handleToggleFocusGroup}
            onClearFocusGroup={() => setFocusedGroupId(null)}
            onJumpToRange={(line, startCol, endCol) =>
              editorRef.current?.revealRange(line, startCol, endCol)
            }
            onRemoveTokenHighlight={handleRemoveTokenHighlight}
            onRemoveGroupHighlights={handleRemoveGroupHighlights}
            autoHighlightsEnabled={autoHighlightsEnabled}
            onClearAllHighlights={handleClearAllHighlights}
            onRestoreAutoHighlights={handleRestoreAutoHighlights}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onSubmitSearch={submitRhymeSearch}
            searchResults={searchResults}
            isSearching={isSearching}
            isDictionaryReady={isReady}
            onInsertWord={(word) => editorRef.current?.insertWord(word)}
          />
        </div>
      </main>

      <div className="hide-while-typing shrink-0">
        <AppFooter onOpenLegal={openLegal} />
      </div>

      <LegalDialog
        page={legalPage}
        onChangePage={openLegal}
        onClose={closeLegal}
      />

      <SavedWritingsModal
        isOpen={isSavedModalOpen}
        onClose={() => setIsSavedModalOpen(false)}
        savedWritings={savedWritings}
        activeSavedId={activeSavedId}
        suggestedTitle={suggestedTitle}
        currentWordCount={stats?.wordCount ?? 0}
        currentHighlightGroupCount={stats?.rhymeGroupCount ?? 0}
        onSaveAsNew={handleSaveAsNew}
        onUpdateActive={handleUpdateActive}
        onOpenWriting={(writing) => requestPage({ kind: 'open', id: writing.id })}
        canOpenWriting={!isShared}
        onRenameWriting={handleRenameWriting}
        onDeleteWriting={handleDeleteWriting}
        onExportWritingJson={handleExportWritingJson}
        onExportCurrentHtml={handleExportCurrentHtml}
        onImportJson={handleImportJson}
        cloudSync={cloudSync}
      />

      <UnsavedLyricsDialog
        isOpen={askedNextPage !== null}
        onSaveFirst={handleSaveFirst}
        onDiscard={handleDiscardLyrics}
        onKeepWriting={handleKeepWriting}
      />
    </div>
  );
}

