import type { Awareness } from 'y-protocols/awareness';
import { cleanName } from './room';

/** Matches the .shared-color-N rules in index.css. */
export const CURSOR_COLOR_COUNT = 8;

export interface Person {
  id: number;
  name: string;
  colorIndex: number;
  isMe: boolean;
}

/**
 * A colour for everyone in the room, without repeats for up to 8 people. Colours come
 * from the IDs, so every device picks the same ones and nobody can send styling to
 * other people. Pass the IDs of everyone, including people without a cursor.
 */
export function cursorColors(clientIds: Iterable<number>): Map<number, number> {
  const colors = new Map<number, number>();
  const used = new Array<number>(CURSOR_COLOR_COUNT).fill(0);
  const give = (id: number, color: number) => {
    colors.set(id, color);
    used[color] += 1;
  };
  const favorite = (id: number) => id % CURSOR_COLOR_COUNT;

  // The lowest ID keeps a colour that several people would get. Only the others move,
  // to the next free colour or, once all are taken, the next least used one.
  const others: number[] = [];
  for (const id of Array.from(clientIds).sort((a, b) => a - b)) {
    if (used[favorite(id)] === 0) give(id, favorite(id));
    else others.push(id);
  }
  for (const id of others) {
    let color = favorite(id);
    const least = Math.min(...used);
    while (used[color] !== least) color = (color + 1) % CURSOR_COLOR_COUNT;
    give(id, color);
  }
  return colors;
}

/** Everyone in the room, with yourself first. */
export function listPeople(awareness: Awareness): Person[] {
  const me = awareness.clientID;
  const colors = cursorColors(awareness.getStates().keys());
  return Array.from(awareness.getStates(), ([id, state]) => ({
    id,
    name: cleanName(state?.name) || 'Guest',
    colorIndex: colors.get(id) ?? 0,
    isMe: id === me,
  })).sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.id - b.id);
}
