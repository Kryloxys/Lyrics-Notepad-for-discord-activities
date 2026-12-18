import { createRequire } from 'node:module';

/**
 * Builds the compact word-info table shipped inside the dictionary asset.
 *
 * One line per dictionary word that has any info:  word<TAB>rank<TAB>pos<TAB>flag
 *   rank  frequency rank in spoken English (1 = most common), empty if unknown
 *         (SUBTLEX-US via `subtlex-word-frequencies`, ISC)
 *   pos   part-of-speech letters: n noun, v verb, a adjective, r adverb, o other
 *         (Penn tags from `en-lexicon`, MIT)
 *   flag  "x" for explicit words (`naughty-words` English list, CC-BY-4.0)
 */
const require = createRequire(import.meta.url);

function posLetters(tags: string): string {
  const out = new Set<string>();
  for (const tag of tags.split('|')) {
    if (tag.startsWith('NN')) out.add('n');
    else if (tag.startsWith('VB') || tag === 'MD') out.add('v');
    else if (tag.startsWith('JJ')) out.add('a');
    else if (tag.startsWith('RB')) out.add('r');
    else out.add('o');
  }
  return [...out].sort().join('');
}

export function buildWordInfo(cmuWords: Iterable<string>): string {
  const subtlex: Array<{ word: string; count: number }> = require('subtlex-word-frequencies');
  const lexicon: Record<string, string> = require('en-lexicon/dist/lexicon.js').default;
  const explicit: string[] = require('naughty-words/en.json');

  const rank = new Map<string, number>();
  subtlex.forEach(({ word }, i) => {
    const w = word.toLowerCase();
    if (!rank.has(w)) rank.set(w, i + 1);
  });

  const pos = new Map<string, Set<string>>();
  for (const [word, tags] of Object.entries(lexicon)) {
    const w = word.toLowerCase();
    if (!/^[a-z']+$/.test(w)) continue;
    const set = pos.get(w) ?? new Set<string>();
    for (const l of posLetters(tags)) set.add(l);
    pos.set(w, set);
  }

  const bad = new Set(
    explicit.filter((w) => /^[a-z]+$/.test(w)).map((w) => w.toLowerCase())
  );
  const isExplicit = (w: string) =>
    bad.has(w) ||
    [/s$/, /es$/, /ed$/, /ing$/, /er$/, /ers$/].some((re) => re.test(w) && bad.has(w.replace(re, '')));

  const seen = new Set<string>();
  const lines: string[] = [];
  for (const raw of cmuWords) {
    const w = raw.replace(/\(\d+\)$/, '').toLowerCase();
    if (seen.has(w) || !/^[a-z']+$/.test(w)) continue;
    seen.add(w);
    const r = rank.get(w);
    const p = pos.get(w);
    const x = isExplicit(w);
    if (r === undefined && !p && !x) continue;
    lines.push(`${w}\t${r ?? ''}\t${p ? [...p].sort().join('') : ''}\t${x ? 'x' : ''}`);
  }
  return lines.join('\n');
}
