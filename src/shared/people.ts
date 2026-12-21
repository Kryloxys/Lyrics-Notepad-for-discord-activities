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

/** Colours come from the ID, so nobody can send styling to other people. */
export function cursorColorIndex(clientId: number): number {
  return Math.abs(Math.trunc(clientId)) % CURSOR_COLOR_COUNT;
}

/** Everyone in the room, with yourself first. */
export function listPeople(awareness: Awareness): Person[] {
  const me = awareness.clientID;
  return Array.from(awareness.getStates(), ([id, state]) => ({
    id,
    name: cleanName(state?.name) || 'Guest',
    colorIndex: cursorColorIndex(id),
    isMe: id === me,
  })).sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.id - b.id);
}
