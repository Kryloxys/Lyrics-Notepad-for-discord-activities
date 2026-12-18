import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Plus,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { ScrollArea } from './ScrollArea';
import {
  ChipSelect,
  GROUP_BY_OPTIONS,
  groupMatches,
  PronunciationPicker,
  RHYME_TYPE_LABELS,
  RhymeDials,
  RhymeFilterRow,
  SearchModeSelect,
} from './AdvancedRhymeSettingsPanel';
import type { AdvancedRhymeSettings, RhymeType } from '../phonetics/rhymePattern';
import { getRhymeColor } from '../phonetics/palette';
import type {
  LyricAnalysisResult,
  RhymeGroup,
  RhymeSearchResult,
  WordToken,
} from '../phonetics/types';

export type InspectorTab = 'families' | 'meter' | 'finder';

interface RhymeInspectorProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  analysis: LyricAnalysisResult | null;
  activeToken: WordToken | null;
  focusedGroupId: string | null;
  onToggleFocusGroup: (groupId: string) => void;
  onClearFocusGroup: () => void;
  onJumpToRange: (lineNumber: number, startColumn: number, endColumn: number) => void;
  onRemoveTokenHighlight: (
    lineNumber: number,
    startColumn: number,
    endColumn: number,
    word: string
  ) => void;
  onRemoveGroupHighlights: (group: RhymeGroup) => void;
  autoHighlightsEnabled: boolean;
  onClearAllHighlights: () => void;
  onRestoreAutoHighlights: () => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onSubmitSearch: (q: string) => void;
  searchResults: RhymeSearchResult[] | null;
  isSearching: boolean;
  isDictionaryReady: boolean;
  onInsertWord: (word: string) => void;
  rhymeSettings: AdvancedRhymeSettings;
  onRhymeSettingsChange: (next: AdvancedRhymeSettings) => void;
  /** Picks which of the searched word's pronunciations the finder matches. */
  onPronunciationsChange: (word: string, used: number[]) => void;
  /** Phones only: closes the slide-in panel. */
  onClosePanel?: () => void;
}

const TYPE_DOT: Record<RhymeType, string> = {
  identical: 'bg-slate-400',
  perfect: 'bg-amber-500',
  slant: 'bg-sky-500',
  assonance: 'bg-violet-500',
  consonance: 'bg-emerald-500',
  other: 'bg-slate-300 dark:bg-slate-600',
};

const LEGEND_TYPES: RhymeType[] = ['perfect', 'slant', 'assonance', 'consonance', 'other'];

const GROUP_PAGE = 40;

export function RhymeInspector({
  activeTab,
  onTabChange,
  analysis,
  activeToken,
  focusedGroupId,
  onToggleFocusGroup,
  onClearFocusGroup,
  onJumpToRange,
  onRemoveTokenHighlight,
  onRemoveGroupHighlights,
  autoHighlightsEnabled,
  onClearAllHighlights,
  onRestoreAutoHighlights,
  searchQuery,
  onSearchQueryChange,
  onSubmitSearch,
  searchResults,
  isSearching,
  isDictionaryReady,
  onInsertWord,
  rhymeSettings,
  onRhymeSettingsChange,
  onPronunciationsChange,
  onClosePanel,
}: RhymeInspectorProps) {
  const [copiedWord, setCopiedWord] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, number>>({});

  const isClassic = rhymeSettings.preset === 'classic';
  const groupedResults = useMemo(
    () =>
      (searchResults ?? []).map((result) => ({
        result,
        groups: result.advanced ? groupMatches(result.advanced.matches, rhymeSettings.groupBy) : [],
      })),
    [searchResults, rhymeSettings.groupBy]
  );

  useEffect(() => {
    setExpandedGroups({});
  }, [searchResults, rhymeSettings.groupBy]);

  const handleCopyWord = async (word: string) => {
    try {
      await navigator.clipboard.writeText(word);
      setCopiedWord(word);
      window.setTimeout(() => setCopiedWord(null), 1400);
    } catch {
      // Clipboard might be unavailable in headless browser; insert fallback is primary
    }
  };

  const handleLookupWord = (word: string) => {
    onSearchQueryChange(word);
    onSubmitSearch(word);
    onTabChange('finder');
  };

  const rhymeGroups = analysis?.rhymeGroups ?? [];
  const nonEmptyLines = (analysis?.lines ?? []).filter((l) => l.wordCount > 0);

  return (
    <aside
      className="flex flex-col h-full bg-white dark:bg-[#12151C] border-l border-slate-200 dark:border-[#1E2430]"
      aria-label="Phonetic Inspector and Rhyme Finder"
    >
      {/* Inspector Tab Bar */}
      <div
        className="flex items-center gap-1 px-3 md:px-4 pt-3 pb-2 border-b border-slate-200 dark:border-[#1E2430] overflow-x-auto"
        role="tablist"
        aria-label="Inspector Views"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'families'}
          onClick={() => onTabChange('families')}
          className={`px-2 md:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'families'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          Rhyme Families
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'meter'}
          onClick={() => onTabChange('meter')}
          className={`px-2 md:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'meter'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          Line Meter
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'finder'}
          onClick={() => onTabChange('finder')}
          className={`px-2 md:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'finder'
              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          Rhyme Finder
        </button>
        {onClosePanel && (
          <button
            type="button"
            onClick={onClosePanel}
            aria-label="Close rhyme panel"
            className="md:hidden ml-auto shrink-0 p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Tab Content */}
      <ScrollArea>
      <div className="pl-5 pr-2 py-4 space-y-5">
        {activeTab === 'families' && (
          <>
            {/* Active Word Phonetic Readout */}
            {activeToken && (
              <section
                aria-label="Active word phonetics"
                className="pb-4 border-b border-slate-200 dark:border-[#1E2430]"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                      {activeToken.word}
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {activeToken.entry.syllables}{' '}
                      {activeToken.entry.syllables === 1 ? 'syl' : 'syls'}
                      {' · '}
                      {activeToken.entry.source === 'cmu' ? 'CMU' : 'Estimated'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {activeToken.rhymeGroupId !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          onRemoveTokenHighlight(
                            activeToken.lineNumber,
                            activeToken.startColumn,
                            activeToken.endColumn,
                            activeToken.word
                          )
                        }
                        className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap cursor-pointer"
                      >
                        Remove Highlight
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleLookupWord(activeToken.normalized)}
                      className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Find Rhymes
                    </button>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  <span>/{activeToken.entry.phonemes.join(' ')}/</span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    Tail: {activeToken.entry.rhymeTail}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {activeToken.entry.stressPattern}
                  </span>
                </div>
              </section>
            )}

            {/* Active Focus Filter Notice */}
            {focusedGroupId && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#171C26] border border-slate-200 dark:border-[#262E3D] text-xs">
                <span className="text-slate-700 dark:text-slate-200">
                  Isolating one rhyme family in editor
                </span>
                <button
                  type="button"
                  onClick={onClearFocusGroup}
                  className="inline-flex items-center gap-1 font-medium text-slate-900 dark:text-slate-100 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Show All
                </button>
              </div>
            )}

            {/* Empty / Populated Rhyme Group List */}
            {!analysis || analysis.stats.wordCount === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Start writing lyrics in the editor
                </p>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Phonetic rhyme families, ARPAbet pronunciations, and syllable
                  counts will highlight asynchronously as you type.
                </p>
              </div>
            ) : rhymeGroups.length === 0 ? (
              <div className="py-8 text-center space-y-2.5">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {!autoHighlightsEnabled
                    ? 'Highlights cleared'
                    : 'No rhyme pairs in this mode yet'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  {!autoHighlightsEnabled
                    ? 'Select words, lines, or sections in the editor to highlight manually, or restore automatic rhyme detection.'
                    : 'Add a matching word, select text to add a manual highlight, or switch to Assonance mode.'}
                </p>
                {!autoHighlightsEnabled && (
                  <button
                    type="button"
                    onClick={onRestoreAutoHighlights}
                    className="mt-1 inline-flex items-center px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950 hover:opacity-90 cursor-pointer"
                  >
                    Restore Auto Highlights
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {rhymeGroups.length}{' '}
                    {rhymeGroups.length === 1 ? 'highlight group' : 'highlight groups'}
                  </span>
                  <div className="flex items-center gap-3">
                    {!autoHighlightsEnabled && (
                      <button
                        type="button"
                        onClick={onRestoreAutoHighlights}
                        className="font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        Restore Auto
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onClearAllHighlights}
                      className="font-medium hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-[#1E2430]">
                {rhymeGroups.map((group) => {
                  const color = getRhymeColor(group.colorIndex);
                  const isFocused = focusedGroupId === group.id;

                  return (
                    <section
                      key={group.id}
                      className="py-3.5 first:pt-0 last:pb-0 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-sm shrink-0 ${color.swatchClass}`}
                            aria-hidden="true"
                          />
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {group.isCustom ? group.displayTail : `-${group.displayTail}`}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {group.occurrences}{' '}
                            {group.occurrences === 1 ? 'match' : 'matches'}
                            {!group.isCustom &&
                              ` · ${group.syllables} ${
                                group.syllables === 1 ? 'syl' : 'syls'
                              }`}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleFocusGroup(group.id)}
                            aria-pressed={isFocused}
                            aria-label={
                              isFocused
                                ? `Unfocus rhyme family ${group.displayTail}`
                                : `Focus rhyme family ${group.displayTail}`
                            }
                            className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              isFocused
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A202C]'
                            }`}
                          >
                            <Crosshair className="w-3 h-3" aria-hidden="true" />
                            {isFocused ? 'Focused' : 'Focus'}
                          </button>

                          <button
                            type="button"
                            onClick={() => onRemoveGroupHighlights(group)}
                            aria-label={`Remove all highlights in ${group.displayTail}`}
                            title="Remove all highlights in this group"
                            className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-[#1A202C] transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {group.tokens.map((tok) => (
                          <div
                            key={tok.id}
                            className={`inline-flex items-center rounded-md border overflow-hidden transition-colors ${color.chipClass}`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToRange(
                                  tok.lineNumber,
                                  tok.startColumn,
                                  tok.endColumn
                                )
                              }
                              className="inline-flex items-baseline gap-1.5 pl-2.5 pr-1.5 py-1 text-xs font-medium cursor-pointer"
                              title={`Jump to line ${tok.lineNumber}`}
                            >
                              <span>{tok.word}</span>
                              <span className="text-[11px] opacity-70 font-mono tabular-nums">
                                L{tok.lineNumber}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onRemoveTokenHighlight(
                                  tok.lineNumber,
                                  tok.startColumn,
                                  tok.endColumn,
                                  tok.word
                                )
                              }
                              aria-label={`Remove highlight from ${tok.word} on line ${tok.lineNumber}`}
                              title={`Remove highlight from "${tok.word}"`}
                              className="pr-1.5 pl-1 py-1 opacity-60 hover:opacity-100 cursor-pointer"
                            >
                              <X className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'meter' && (
          <>
            {nonEmptyLines.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No lyric lines analyzed yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Type lines in the editor to inspect syllable counts and stress
                  cadence.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#1E2430] text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">Line</th>
                      <th className="py-2 pr-3 font-medium text-right">Syl</th>
                      <th className="py-2 pr-3 font-medium">End Word</th>
                      <th className="py-2 font-medium">Stress Cadence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1A202C] text-xs">
                    {nonEmptyLines.map((line) => {
                      const color =
                        line.endColorIndex !== null
                          ? getRhymeColor(line.endColorIndex)
                          : null;
                      return (
                        <tr
                          key={line.lineNumber}
                          className="hover:bg-slate-50 dark:hover:bg-[#171C26] transition-colors"
                        >
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            <button
                              type="button"
                              onClick={() => onJumpToRange(line.lineNumber, 1, 1)}
                              className="hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                            >
                              {String(line.lineNumber).padStart(2, '0')}
                            </button>
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right font-semibold text-slate-900 dark:text-slate-100">
                            {line.syllables}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {line.endWord ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                                {color && (
                                  <span
                                    className={`w-2 h-2 rounded-xs shrink-0 ${color.swatchClass}`}
                                    aria-hidden="true"
                                  />
                                )}
                                {line.endWord}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                            {line.stressPattern}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {activeTab === 'finder' && (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSubmitSearch(searchQuery);
              }}
              className="space-y-2"
            >
              <label htmlFor="cmu-rhyme-search" className="sr-only">
                Word to find rhymes for
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="cmu-rhyme-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      onSearchQueryChange(e.target.value);
                      onSubmitSearch(e.target.value);
                    }}
                    placeholder="Find rhymes for… (e.g. night, fire, rain)"
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#262E3D] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!isDictionaryReady || !searchQuery.trim()}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Search
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <SearchModeSelect settings={rhymeSettings} onChange={onRhymeSettingsChange} />
                {!isClassic && (
                  <ChipSelect
                    label="Group by"
                    value={rhymeSettings.groupBy}
                    options={GROUP_BY_OPTIONS}
                    onChange={(v) =>
                      onRhymeSettingsChange({ ...rhymeSettings, groupBy: v as AdvancedRhymeSettings['groupBy'] })
                    }
                  />
                )}
              </div>
            </form>

            {!isClassic && (
              <>
                <RhymeFilterRow settings={rhymeSettings} onChange={onRhymeSettingsChange} />
                <RhymeDials settings={rhymeSettings} onChange={onRhymeSettingsChange} />
              </>
            )}
            {isClassic && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Classic shows the original perfect and slant lists. Pick another
                search to use the filters and sound dials.
              </p>
            )}

            {isSearching && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Searching CMU Pronouncing Dictionary...
              </p>
            )}

            {!searchResults && !isSearching && (
              <div className="py-6 space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Search any English word to inspect its ARPAbet transcription and
                  insert perfect or slant rhymes directly at your cursor.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {['midnight', 'melody', 'static', 'horizon', 'cadence'].map(
                    (sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => handleLookupWord(sample)}
                        className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171C26] cursor-pointer"
                      >
                        {sample}
                      </button>
                    )
                  )}
                </div>
              </div>
            )}

            {groupedResults.map(({ result: searchResult, groups: advancedGroups }, resultIndex) => {
              const advanced = searchResult.advanced ?? null;
              return (
                <div
                  key={`${resultIndex}:${searchResult.query}`}
                  className={resultIndex > 0 ? 'pt-4 border-t-2 border-slate-200 dark:border-[#262E3D]' : ''}
                >
                {searchResult.entry && advanced && (
                  <div className="space-y-3">
                    <div className="pt-1 pb-2 border-b border-slate-200 dark:border-[#1E2430] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Volume2 className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {searchResult.entry.word}
                          </span>
                          <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 truncate">
                            {advanced.pattern.length ? advanced.pattern.join(' ') : '(empty)'}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          {advanced.total} {advanced.total === 1 ? 'word' : 'words'}
                        </span>
                      </div>
                      {resultIndex === 0 && (
                      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                        {LEGEND_TYPES.map((t) => (
                          <span key={t} className="inline-flex items-center gap-1">
                            <span className={`w-1.5 h-1.5 rounded-full ${TYPE_DOT[t]}`} aria-hidden="true" />
                            {RHYME_TYPE_LABELS[t]}
                          </span>
                        ))}
                        <span className="font-semibold text-slate-600 dark:text-slate-300">bold = common</span>
                      </div>
                      )}
                      {advanced.pronunciations.length > 1 && (
                        <PronunciationPicker
                          pronunciations={advanced.pronunciations}
                          used={advanced.used}
                          onChange={(used) => onPronunciationsChange(searchResult.query, used)}
                        />
                      )}
                    </div>

                    {advanced.pattern.length === 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        These dials remove every sound from the pattern. Turn
                        consonants or vowels back on in Sound dials.
                      </p>
                    )}
                    {advanced.pattern.length > 0 && advanced.total === 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No words match. Try a looser search, include rare words, or
                        allow extra sounds in Sound dials.
                      </p>
                    )}

                    {advancedGroups.map(({ key: groupKey, label, items }) => {
                      const key = `${searchResult.query}:${groupKey}`;
                      const shown = expandedGroups[key] ?? GROUP_PAGE;
                      return (
                        <section key={key} className="space-y-1">
                          <h3 className="text-[11px] font-medium text-slate-500 dark:text-slate-400 font-mono">
                            {label} <span className="text-slate-400 dark:text-slate-500">({items.length})</span>
                          </h3>
                          <p className="text-[13px] leading-relaxed text-slate-800 dark:text-slate-200">
                            {items.slice(0, shown).map((item, i) => (
                              <Fragment key={item.word}>
                              <span className="whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onInsertWord(item.word)}
                                  title={`Insert "${item.word}" · ${RHYME_TYPE_LABELS[item.type].toLowerCase()} · /${item.phonemes.join(' ')}/`}
                                  className={`inline-flex items-baseline gap-1 rounded hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer ${
                                    item.rank !== undefined && item.rank <= 3000
                                      ? 'font-semibold'
                                      : item.rank === undefined
                                        ? 'text-slate-400 dark:text-slate-500'
                                        : ''
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full self-center shrink-0 ${TYPE_DOT[item.type]}`}
                                    aria-hidden="true"
                                  />
                                  {item.word}
                                </button>
                                {i < Math.min(shown, items.length) - 1 && (
                                  <span className="text-slate-300 dark:text-slate-600">,</span>
                                )}
                              </span>{' '}
                              </Fragment>
                            ))}
                            {items.length > shown && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedGroups((g) => ({ ...g, [key]: shown + GROUP_PAGE * 2 }))
                                }
                                className="ml-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                              >
                                +{items.length - shown} more
                              </button>
                            )}
                          </p>
                        </section>
                      );
                    })}
                    {advanced.total > advanced.matches.length && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Showing the closest {advanced.matches.length} of {advanced.total} words.
                      </p>
                    )}
                  </div>
                )}

                {searchResult.entry && !advanced && (
                  <div className="space-y-5">
                    {/* Word Phonetic Breakdown */}
                    <div className="pb-3.5 border-b border-slate-200 dark:border-[#1E2430] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Volume2
                            className="w-3.5 h-3.5 text-amber-500 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {searchResult.entry.word}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {searchResult.entry.syllables}{' '}
                          {searchResult.entry.syllables === 1 ? 'syllable' : 'syllables'}
                          {' · '}
                          {searchResult.entry.source === 'cmu'
                            ? 'CMU Dictionary'
                            : 'Estimated'}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                        /{searchResult.entry.phonemes.join(' ')}/ · Tail:{' '}
                        {searchResult.entry.rhymeTail}
                      </p>
                    </div>

                    {/* Perfect Rhymes */}
                    <section className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Perfect Rhymes ({searchResult.perfectRhymes.length})
                      </h3>
                      {searchResult.perfectRhymes.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No exact multi-syllable tail matches in CMU; see slant
                          rhymes below.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {searchResult.perfectRhymes.map((item) => (
                            <div
                              key={item.word}
                              className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#262E3D] bg-slate-50 dark:bg-[#171C26] overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() => onInsertWord(item.word)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-300 transition-colors cursor-pointer"
                                title={`Insert "${item.word}" at cursor (${item.syllables} syl)`}
                              >
                                <Plus className="w-3 h-3 opacity-60" aria-hidden="true" />
                                <span>{item.word}</span>
                                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                  {item.syllables}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyWord(item.word)}
                                aria-label={`Copy ${item.word}`}
                                className="px-1.5 py-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border-l border-slate-200 dark:border-[#262E3D] cursor-pointer"
                              >
                                {copiedWord === item.word ? (
                                  <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Slant & Near Rhymes */}
                    {searchResult.slantRhymes.length > 0 && (
                      <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#1E2430]">
                        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Slant &amp; Assonance Rhymes ({searchResult.slantRhymes.length})
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {searchResult.slantRhymes.map((item) => (
                            <button
                              key={item.word}
                              type="button"
                              onClick={() => onInsertWord(item.word)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-[#262E3D] text-slate-700 dark:text-slate-300 hover:bg-amber-500/15 hover:border-amber-500/40 transition-colors cursor-pointer"
                              title={`Insert "${item.word}" (${item.rhymeTail})`}
                            >
                              <span>{item.word}</span>
                              <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                {item.syllables}
                              </span>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                )}
                {!searchResult.entry && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No pronunciation found for &ldquo;{searchResult.query}&rdquo;.
                  </p>
                )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      </ScrollArea>
    </aside>
  );
}
