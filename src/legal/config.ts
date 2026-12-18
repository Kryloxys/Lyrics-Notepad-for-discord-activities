/** Where tips are sent (e.g. a Ko-fi, GitHub Sponsors or Buy Me a Coffee page). */
export function getTipUrl(): string | null {
  const url = import.meta.env.VITE_TIP_URL?.trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export const LEGAL_EFFECTIVE_DATE = '18 December 2026';
export const CONTACT_URL = 'https://github.com/Kryloxys/Lyrics-Notepad-for-discord-activities/issues';
export const SOURCE_URL = 'https://github.com/Kryloxys/Lyrics-Notepad-for-discord-activities';

export type LegalPage = 'privacy' | 'terms' | 'licences';

export const LEGAL_PAGES: Array<{ id: LegalPage; label: string }> = [
  { id: 'privacy', label: 'Privacy' },
  { id: 'terms', label: 'Terms' },
  { id: 'licences', label: 'Licences' },
];

/** Linkable addresses such as /#privacy, usable as the Google consent-screen URLs. */
export function pageFromHash(hash: string): LegalPage | null {
  const id = hash.replace(/^#\/?/, '').toLowerCase();
  return LEGAL_PAGES.some((p) => p.id === id) ? (id as LegalPage) : null;
}
