export interface RhymeColorToken {
  name: string;
  hex: string;
  swatchClass: string;
  chipClass: string;
}

export const RHYME_PALETTE: RhymeColorToken[] = [
  {
    name: 'Teal',
    hex: '#2DD4BF',
    swatchClass: 'bg-teal-400',
    chipClass:
      'bg-teal-500/12 text-teal-900 border-teal-500/40 hover:bg-teal-500/22 dark:bg-teal-400/15 dark:text-teal-300 dark:border-teal-400/35 dark:hover:bg-teal-400/25',
  },
  {
    name: 'Amber',
    hex: '#F59E0B',
    swatchClass: 'bg-amber-500',
    chipClass:
      'bg-amber-500/12 text-amber-900 border-amber-500/40 hover:bg-amber-500/22 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35 dark:hover:bg-amber-500/25',
  },
  {
    name: 'Emerald',
    hex: '#34D399',
    swatchClass: 'bg-emerald-400',
    chipClass:
      'bg-emerald-500/12 text-emerald-900 border-emerald-500/40 hover:bg-emerald-500/22 dark:bg-emerald-400/15 dark:text-emerald-300 dark:border-emerald-400/35 dark:hover:bg-emerald-400/25',
  },
  {
    name: 'Rose',
    hex: '#FB7185',
    swatchClass: 'bg-rose-400',
    chipClass:
      'bg-rose-500/12 text-rose-900 border-rose-500/40 hover:bg-rose-500/22 dark:bg-rose-400/15 dark:text-rose-300 dark:border-rose-400/35 dark:hover:bg-rose-400/25',
  },
  {
    name: 'Violet',
    hex: '#A78BFA',
    swatchClass: 'bg-violet-400',
    chipClass:
      'bg-violet-500/12 text-violet-900 border-violet-500/40 hover:bg-violet-500/22 dark:bg-violet-400/15 dark:text-violet-300 dark:border-violet-400/35 dark:hover:bg-violet-400/25',
  },
  {
    name: 'Orange',
    hex: '#FB923C',
    swatchClass: 'bg-orange-400',
    chipClass:
      'bg-orange-500/12 text-orange-900 border-orange-500/40 hover:bg-orange-500/22 dark:bg-orange-400/15 dark:text-orange-300 dark:border-orange-400/35 dark:hover:bg-orange-400/25',
  },
  {
    name: 'Sky',
    hex: '#38BDF8',
    swatchClass: 'bg-sky-400',
    chipClass:
      'bg-sky-500/12 text-sky-900 border-sky-500/40 hover:bg-sky-500/22 dark:bg-sky-400/15 dark:text-sky-300 dark:border-sky-400/35 dark:hover:bg-sky-400/25',
  },
  {
    name: 'Pink',
    hex: '#F472B6',
    swatchClass: 'bg-pink-400',
    chipClass:
      'bg-pink-500/12 text-pink-900 border-pink-500/40 hover:bg-pink-500/22 dark:bg-pink-400/15 dark:text-pink-300 dark:border-pink-400/35 dark:hover:bg-pink-400/25',
  },
  {
    name: 'Lime',
    hex: '#A3E635',
    swatchClass: 'bg-lime-400',
    chipClass:
      'bg-lime-600/12 text-lime-900 border-lime-600/40 hover:bg-lime-600/22 dark:bg-lime-400/15 dark:text-lime-300 dark:border-lime-400/35 dark:hover:bg-lime-400/25',
  },
  {
    name: 'Indigo',
    hex: '#818CF8',
    swatchClass: 'bg-indigo-400',
    chipClass:
      'bg-indigo-500/12 text-indigo-900 border-indigo-500/40 hover:bg-indigo-500/22 dark:bg-indigo-400/15 dark:text-indigo-300 dark:border-indigo-400/35 dark:hover:bg-indigo-400/25',
  },
  {
    name: 'Coral',
    hex: '#F87171',
    swatchClass: 'bg-red-400',
    chipClass:
      'bg-red-500/12 text-red-900 border-red-500/40 hover:bg-red-500/22 dark:bg-red-400/15 dark:text-red-300 dark:border-red-400/35 dark:hover:bg-red-400/25',
  },
  {
    name: 'Cyan',
    hex: '#22D3EE',
    swatchClass: 'bg-cyan-400',
    chipClass:
      'bg-cyan-600/12 text-cyan-900 border-cyan-600/40 hover:bg-cyan-600/22 dark:bg-cyan-400/15 dark:text-cyan-300 dark:border-cyan-400/35 dark:hover:bg-cyan-400/25',
  },
];

export function getRhymeColor(colorIndex: number): RhymeColorToken {
  const idx =
    ((colorIndex % RHYME_PALETTE.length) + RHYME_PALETTE.length) %
    RHYME_PALETTE.length;
  return RHYME_PALETTE[idx];
}
