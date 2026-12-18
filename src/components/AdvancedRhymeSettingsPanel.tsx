import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, RotateCcw, Settings2 } from 'lucide-react';
import {
  basePhoneme,
  COMMON_RANK,
  DEFAULT_RHYME_SETTINGS,
  extractSounds,
  settingsForPreset,
  type AdvancedRhymeSettings,
  type GroupBy,
  type RhymePresetId,
  type RhymeType,
} from '../phonetics/rhymePattern';
import type { AdvancedRhymeMatch } from '../phonetics/types';

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

type Options = Array<[string, string]>;

export const PRESET_GROUPS: Array<{ label: string; options: Array<[RhymePresetId, string]> }> = [
  {
    label: 'Rhymes',
    options: [
      ['best', 'Best rhymes'],
      ['more', 'More rhymes'],
      ['loose', 'Loose rhymes'],
      ['perfect', 'Perfect only'],
      ['additive', 'Perfect + extra consonants'],
      ['additivePlus', 'Perfect + extra sounds'],
      ['family', 'Consonant family swaps'],
      ['vowelShift', 'Nearby vowels'],
    ],
  },
  {
    label: 'Sound play',
    options: [
      ['soundsLike', 'Contains the word\u2019s sounds'],
      ['stressedContains', 'Contains the stressed syllable'],
      ['stressedPlus1', 'Stressed vowel + next sound'],
      ['chunk4', 'Shares 4 sounds in a row'],
      ['alliteration', 'Alliteration'],
      ['consonance', 'Consonance'],
      ['assonance', 'Assonance'],
      ['vowelSandwich', 'Same outer sounds'],
      ['reverse', 'Sounds reversed'],
      ['homophone', 'Sound-alikes'],
    ],
  },
  {
    label: 'Other',
    options: [
      ['classic', 'Classic lists'],
      ['custom', 'Custom dials'],
    ],
  },
];

export const RHYME_TYPE_LABELS: Record<RhymeType, string> = {
  identical: 'Identical',
  perfect: 'Perfect',
  slant: 'Slant',
  assonance: 'Assonance',
  consonance: 'Consonance',
  other: 'Other',
};

const FILTERS: Array<{ field: keyof AdvancedRhymeSettings; label: string; options: Options }> = [
  {
    field: 'pos',
    label: 'Word type',
    options: [
      ['any', 'Any word type'],
      ['n', 'Nouns'],
      ['v', 'Verbs'],
      ['a', 'Adjectives'],
      ['r', 'Adverbs'],
    ],
  },
  {
    field: 'commonness',
    label: 'Commonness',
    options: [
      ['common', 'Common words'],
      ['known', 'Everyday + less common'],
      ['all', 'Include rare words'],
    ],
  },
  {
    field: 'stressFilter',
    label: 'Stress',
    options: [
      ['any', 'Any stress'],
      ['samePattern', 'Same stress pattern'],
      ['sameSyllables', 'Same syllable count'],
    ],
  },
  {
    field: 'safety',
    label: 'Safety',
    options: [
      ['any', 'Any words'],
      ['clean', 'Hide explicit'],
    ],
  },
];

const SOUND_CLASS: Options = [
  ['none', 'Nothing'],
  ['consonantsNoNRL', 'Consonants (not N, R, L)'],
  ['consonants', 'Consonants'],
  ['vowels', 'Vowels'],
  ['any', 'Any sound'],
];

const DIALS: Array<{ field: keyof AdvancedRhymeSettings; label: string; help: string; options: Options }> = [
  {
    field: 'extractor',
    label: 'Piece',
    help: 'Which part of the word to match',
    options: [
      ['endRhyme', 'Rhyme tail (last stressed vowel on)'],
      ['endRhymePlus', 'Rhyme tail + consonant before'],
      ['stressedSyllable', 'Stressed syllable'],
      ['stressedVowel', 'Stressed vowel'],
      ['stressedPlus1', 'Stressed vowel + 1 sound'],
      ['stressedPlus2', 'Stressed vowel + 2 sounds'],
      ['stressedPlus3', 'Stressed vowel + 3 sounds'],
      ['firstTwo', 'First two sounds'],
      ['toFirstVowel', 'Start through first vowel'],
      ['fromFirstVowel', 'First vowel to end'],
      ['fromSecondVowel', 'Second vowel to end'],
      ['lastSyllable', 'Last syllable'],
      ['lastTwoSyllables', 'Last 2 syllables'],
      ['lastThreeSyllables', 'Last 3 syllables'],
      ['firstSyllable', 'First syllable'],
      ['vowels', 'Vowels only'],
      ['consonants', 'Consonants only'],
      ['outerSounds', 'First and last sounds'],
      ['wholeWord', 'Whole word'],
      ['chunk3', 'Any 3 sounds in a row'],
      ['chunk4', 'Any 4 sounds in a row'],
      ['chunk5', 'Any 5 sounds in a row'],
    ],
  },
  {
    field: 'order',
    label: 'Order',
    help: 'Match the sounds forwards or backwards',
    options: [
      ['normal', 'Forwards'],
      ['reversed', 'Backwards'],
    ],
  },
  {
    field: 'consonantMatch',
    label: 'Consonants',
    help: 'How close each consonant must be',
    options: [
      ['exact', 'Same'],
      ['voicing', 'Same or voicing mate (T/D)'],
      ['familyVoicing', 'Same family and voicing'],
      ['family', 'Same family'],
      ['any', 'Any consonant'],
      ['deleted', 'Ignore consonants'],
    ],
  },
  {
    field: 'vowelMatch',
    label: 'Vowels',
    help: 'How close each vowel must be',
    options: [
      ['exact', 'Same'],
      ['shifted', 'Same or nearby'],
      ['any', 'Any vowel'],
      ['deleted', 'Ignore vowels'],
    ],
  },
  {
    field: 'stress',
    label: 'Vowel stress',
    help: 'Whether vowel stress must line up',
    options: [
      ['ignore', 'Ignore'],
      ['stressedUnstressed', 'Stressed vs unstressed'],
      ['exact', 'Exact level'],
    ],
  },
  {
    field: 'allowBetween',
    label: 'Between',
    help: 'Extra sounds allowed inside the pattern',
    options: SOUND_CLASS,
  },
  {
    field: 'anchor',
    label: 'Position',
    help: 'Where the pattern sits in the word',
    options: [
      ['start', 'Starts with'],
      ['inside', 'Contains'],
      ['end', 'Ends with'],
      ['whole', 'Whole word'],
    ],
  },
  {
    field: 'anchorEdge',
    label: 'Edge',
    help: 'Extra sounds allowed past the anchored edge',
    options: SOUND_CLASS,
  },
  {
    field: 'rhymeFilter',
    label: 'Rhymes',
    help: 'Hide exact rhymes to find fresher words',
    options: [
      ['all', 'Allow all'],
      ['noPerfect', 'Hide perfect rhymes'],
      ['noRhymes', 'Hide perfect and slant'],
    ],
  },
];

export const GROUP_BY_OPTIONS: Array<[GroupBy, string]> = [
  ['syllablesStress', 'Syllables + stress'],
  ['syllables', 'Syllables'],
  ['rhymeTail', 'Rhyme tail'],
  ['stressedVowel', 'Stressed vowel'],
  ['pos', 'Word type'],
  ['commonness', 'Commonness'],
  ['firstLetter', 'First letter'],
  ['letterCount', 'Letter count'],
  ['none', 'No groups'],
];

// ---------------------------------------------------------------------------
// Small controls
// ---------------------------------------------------------------------------

interface ChipSelectProps {
  label: string;
  value: string;
  options: Options;
  onChange: (value: string) => void;
  title?: string;
  highlight?: boolean;
  children?: ReactNode;
}

/** A compact dropdown that shows its label and current value inline. */
export function ChipSelect({ label, value, options, onChange, title, highlight, children }: ChipSelectProps) {
  const current = options.find(([v]) => v === value)?.[1] ?? value;
  return (
    <label
      title={title ? `${label}: ${title}` : label}
      className={`relative inline-flex items-center gap-1 max-w-full h-7 pl-2 pr-6 rounded-md border text-[11px] cursor-pointer transition-colors ${
        highlight
          ? 'border-amber-500/60 bg-amber-500/10 text-amber-800 dark:text-amber-200'
          : 'border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#11151D] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-[#333C4E]'
      }`}
    >
      <span className="text-slate-400 dark:text-slate-500 shrink-0">{label}</span>
      <span className="font-medium truncate">{current}</span>
      <ChevronDown className="w-3 h-3 absolute right-1.5 text-slate-400 pointer-events-none" aria-hidden="true" />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        {children ??
          options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
      </select>
    </label>
  );
}

// ---------------------------------------------------------------------------
// Search mode select
// ---------------------------------------------------------------------------

const ALL_PRESET_OPTIONS: Options = PRESET_GROUPS.flatMap((g) => g.options);

export function SearchModeSelect({
  settings,
  onChange,
}: {
  settings: AdvancedRhymeSettings;
  onChange: (next: AdvancedRhymeSettings) => void;
}) {
  return (
    <ChipSelect
      label="Find"
      value={settings.preset}
      options={ALL_PRESET_OPTIONS}
      onChange={(v) => onChange(settingsForPreset(v as RhymePresetId, settings))}
      highlight
    >
      {PRESET_GROUPS.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </optgroup>
      ))}
    </ChipSelect>
  );
}

// ---------------------------------------------------------------------------
// Pronunciations
// ---------------------------------------------------------------------------

export function PronunciationPicker({
  pronunciations,
  used,
  onChange,
}: {
  pronunciations: string[][];
  used: number[];
  onChange: (used: number[]) => void;
}) {
  if (pronunciations.length === 0) return null;
  const toggle = (i: number) => {
    const next = used.includes(i) ? used.filter((u) => u !== i) : [...used, i].sort((a, b) => a - b);
    // Keep at least one ticked
    if (next.length > 0) onChange(next);
  };
  return (
    <fieldset className="space-y-1">
      <legend className="text-[10.5px] text-slate-500 dark:text-slate-400">
        {pronunciations.length === 1 ? 'Pronunciation' : 'Pronunciations to match'}
      </legend>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {pronunciations.map((p, i) => (
          <label
            key={i}
            className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={used.includes(i)}
              disabled={pronunciations.length === 1}
              onChange={() => toggle(i)}
              className="accent-amber-500 w-3.5 h-3.5 cursor-pointer"
            />
            {p.join(' ')}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Filters and dials
// ---------------------------------------------------------------------------

export function RhymeFilterRow({
  settings,
  onChange,
}: {
  settings: AdvancedRhymeSettings;
  onChange: (next: AdvancedRhymeSettings) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Word filters">
      {FILTERS.map(({ field, label, options }) => (
        <ChipSelect
          key={field}
          label={label}
          value={String(settings[field])}
          options={options}
          onChange={(v) => onChange({ ...settings, [field]: v })}
          highlight={settings[field] !== DEFAULT_RHYME_SETTINGS[field]}
        />
      ))}
    </div>
  );
}

export function RhymeDials({
  settings,
  onChange,
}: {
  settings: AdvancedRhymeSettings;
  onChange: (next: AdvancedRhymeSettings) => void;
}) {
  const [open, setOpen] = useState(settings.preset === 'custom');
  const id = useId();
  // Any manual dial change turns the search into a custom one
  const update = (patch: Partial<AdvancedRhymeSettings>) =>
    onChange({ ...settings, ...patch, preset: 'custom' });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={id}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
        >
          <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
          Sound dials
          <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {open && (
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_RHYME_SETTINGS })}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Reset all
          </button>
        )}
      </div>
      {open && (
        <div
          id={id}
          role="group"
          aria-label="Sound dials"
          className="flex flex-wrap gap-1.5 p-2 rounded-lg bg-slate-50 dark:bg-[#0F131C] border border-slate-200 dark:border-[#1E2430]"
        >
          {DIALS.map(({ field, label, help, options }) => (
            <ChipSelect
              key={field}
              label={label}
              title={help}
              value={String(settings[field])}
              options={options}
              onChange={(v) => update({ [field]: v } as Partial<AdvancedRhymeSettings>)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------

const POS_NAMES: Record<string, string> = {
  n: 'Nouns',
  v: 'Verbs',
  a: 'Adjectives',
  r: 'Adverbs',
  o: 'Other words',
};

/** "SU" → "DUM-da" */
export function stressBeats(stress: string): string {
  return stress
    .split('')
    .map((c) => (c === 'S' ? 'DUM' : 'da'))
    .join('-');
}

function primaryVowel(phonemes: string[]): string {
  const p = phonemes.find((x) => x.endsWith('1')) ?? phonemes.find((x) => /[012]$/.test(x));
  return p ? basePhoneme(p) : '?';
}

function groupKey(m: AdvancedRhymeMatch, by: GroupBy): [string | number, string] {
  switch (by) {
    case 'syllables':
      return [m.syllables, `${m.syllables} ${m.syllables === 1 ? 'syllable' : 'syllables'}`];
    case 'syllablesStress':
      return [
        `${String(m.syllables).padStart(2, '0')}${m.stress.replace(/S/g, 'A').replace(/U/g, 'B')}`,
        `${m.syllables} syl · ${stressBeats(m.stress)}`,
      ];
    case 'firstLetter':
      return [m.word[0], m.word[0].toUpperCase()];
    case 'stressedVowel': {
      const v = primaryVowel(m.phonemes);
      return [v, `Stressed ${v}`];
    }
    case 'rhymeTail': {
      const t = extractSounds(m.phonemes, 'endRhyme').map(basePhoneme).join(' ');
      return [t, `-${t}`];
    }
    case 'pos': {
      const p = m.pos[0] ?? '';
      return [p ? 'nvaro'.indexOf(p) : 9, POS_NAMES[p] ?? 'Unknown word type'];
    }
    case 'commonness':
      if (m.rank !== undefined && m.rank <= 3000) return [0, 'Very common'];
      if (m.rank !== undefined && m.rank <= COMMON_RANK) return [1, 'Common'];
      if (m.rank !== undefined) return [2, 'Less common'];
      return [3, 'Rare'];
    case 'letterCount':
      return [m.word.length, `${m.word.length} letters`];
    default:
      return [0, 'All matches'];
  }
}

export interface MatchGroup {
  key: string;
  label: string;
  items: AdvancedRhymeMatch[];
}

export function groupMatches(matches: AdvancedRhymeMatch[], by: GroupBy): MatchGroup[] {
  const groups = new Map<string, { sort: string | number; label: string; items: AdvancedRhymeMatch[] }>();
  for (const m of matches) {
    const [sort, label] = groupKey(m, by);
    const k = String(sort);
    const g = groups.get(k);
    if (g) g.items.push(m);
    else groups.set(k, { sort, label, items: [m] });
  }
  return [...groups.entries()]
    .sort(([, a], [, b]) =>
      typeof a.sort === 'number' && typeof b.sort === 'number'
        ? a.sort - b.sort
        : String(a.sort).localeCompare(String(b.sort))
    )
    .map(([key, g]) => ({ key, label: g.label, items: g.items }));
}
