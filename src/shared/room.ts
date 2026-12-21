/** Longest guest name shown to other people. */
export const MAX_NAME_LENGTH = 24;

const NAME_KEY = 'cadence.guestName.v1';

/**
 * Everyone in one Discord Activity has the same instance ID. It is hashed so the
 * raw ID is not used as a channel name. Knowing the ID is all it takes to join.
 */
export async function roomNameFor(instanceId: string): Promise<string> {
  const bytes = new TextEncoder().encode(`rhyme-book:${instanceId}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
  return `pad-${hex.slice(0, 40)}`;
}

/** Names arrive from other people's devices, so treat them as untrusted text. */
export function cleanName(input: unknown): string {
  if (typeof input !== 'string') return '';
  const visible = input
    .slice(0, 200)
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(visible).slice(0, MAX_NAME_LENGTH).join('').trim();
}

export function readGuestName(
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage
): string {
  try {
    const saved = cleanName(storage?.getItem(NAME_KEY));
    if (saved) return saved;
  } catch {
    // Ignore storage errors
  }
  const name = `Rhymer ${10 + Math.floor(Math.random() * 90)}`;
  writeGuestName(name, storage);
  return name;
}

export function writeGuestName(
  name: string,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage
): void {
  try {
    storage?.setItem(NAME_KEY, name);
  } catch {
    // Ignore storage errors
  }
}
