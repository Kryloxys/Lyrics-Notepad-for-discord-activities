import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import { CURSOR_COLOR_COUNT, cursorColors, listPeople } from './people';

/** The same IDs in an order that differs between runs of the loop. */
const shuffled = (ids: number[], seed: number) =>
  ids
    .map((id, i) => ({ id, key: ((i + 1) * 7919 * (seed + 1)) % 101 }))
    .sort((a, b) => a.key - b.key)
    .map(({ id }) => id);

const randomIds = (count: number) => {
  const ids = new Set<number>();
  while (ids.size < count) ids.add(Math.floor(Math.random() * 2 ** 32));
  return Array.from(ids);
};

test('people keep the colour of their ID while nobody else has it', () => {
  assert.deepEqual(Object.fromEntries(cursorColors([8, 17, 4294967295])), {
    8: 0,
    17: 1,
    4294967295: 7,
  });
  assert.equal(cursorColors([]).size, 0);
});

test('when two people match, the higher ID gets the next free colour', () => {
  // 2, 10 and 18 all start from colour 2, and 3 has the one after it
  const colors = cursorColors([18, 3, 10, 2]);
  assert.deepEqual(Object.fromEntries(colors), { 2: 2, 3: 3, 10: 4, 18: 5 });
  // Past the last colour it goes back to the first
  assert.deepEqual(Object.fromEntries(cursorColors([7, 15])), { 7: 7, 15: 0 });
});

test('up to 8 people never share a colour, and every device agrees', () => {
  for (let run = 0; run < 500; run++) {
    for (let count = 1; count <= CURSOR_COLOR_COUNT; count++) {
      const ids = randomIds(count);
      const colors = cursorColors(ids);
      assert.equal(new Set(colors.values()).size, count, `repeated for ${ids}`);
      for (let seed = 0; seed < 3; seed++) {
        const elsewhere = cursorColors(shuffled(ids, seed));
        for (const id of ids) assert.equal(elsewhere.get(id), colors.get(id), `differs for ${ids}`);
      }
    }
  }
});

test('from the 9th person on, colours repeat evenly', () => {
  for (const count of [9, 16, 17, 40]) {
    // The worst case: everyone starts from the same colour
    for (const ids of [randomIds(count), Array.from({ length: count }, (_, i) => i * 8)]) {
      const colors = cursorColors(ids);
      assert.equal(colors.size, count);
      const uses = Array.from({ length: CURSOR_COLOR_COUNT }, () => 0);
      for (const color of colors.values()) uses[color] += 1;
      assert.ok(Math.max(...uses) <= Math.ceil(count / CURSOR_COLOR_COUNT), `${uses} for ${ids}`);
      assert.ok(Math.min(...uses) >= 1, `${uses} for ${ids}`);
    }
  }
});

test('the list of people counts everyone, even without a cursor', (t) => {
  const doc = new Y.Doc();
  doc.clientID = 10;
  const awareness = new Awareness(doc);
  t.after(() => awareness.destroy());
  awareness.setLocalStateField('name', 'Ana');
  awareness.states.set(2, { name: 'Ben' });
  assert.deepEqual(listPeople(awareness), [
    { id: 10, name: 'Ana', colorIndex: 3, isMe: true },
    { id: 2, name: 'Ben', colorIndex: 2, isMe: false },
  ]);
  awareness.states.delete(2);
  assert.equal(listPeople(awareness)[0].colorIndex, 2);
});
