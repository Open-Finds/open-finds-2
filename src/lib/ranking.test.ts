import { expect, it } from 'vitest';
import { dropAt, dropIn, moveOne, putIn, takeOut, type Ranked } from './ranking';

const list: Ranked[] = [{ id: 'a', tier: 'S' }, { id: 'b', tier: 'S' }, { id: 'c', tier: 'A' }];
const say = (l: Ranked[]) => l.map((r) => r.id + r.tier).join(' ');

it('a shop put in a tier goes last in it, and a second tap changes nothing', () => {
  expect(say(putIn(list, 'd', 'S'))).toBe('aS bS dS cA');
  expect(say(putIn(list, 'a', 'D'))).toBe('bS cA aD');
  expect(putIn(list, 'a', 'S')).toBe(list);
  expect(say(takeOut(list, 'b'))).toBe('aS cA');
});

it('one up or down keeps the numbers and the letters in step', () => {
  expect(say(moveOne(list, 'b', -1))).toBe('bS aS cA');
  // Over the edge of its tier: same number, next letter.
  expect(say(moveOne(list, 'c', -1))).toBe('aS bS cS');
  expect(say(moveOne(list, 'b', 1))).toBe('aS bA cA');
  expect(moveOne(list, 'a', -1)).toBe(list);
  expect(moveOne(list, 'c', 1)).toBe(list);
});

it('a shop dropped in a tier goes where it was let go', () => {
  expect(say(dropIn(list, 'c', 'S', 'b'))).toBe('aS cS bS');
  expect(say(dropIn(list, 'a', 'S', null))).toBe('bS aS cA');
  expect(say(dropIn(list, 'new', 'D', null))).toBe('aS bS cA newD');
  expect(say(dropIn(list, 'b', 'S', 'a'))).toBe('bS aS cA');
});

it('dropped in the 1, 2, 3 list it keeps its letter when that fits, or takes the nearest one', () => {
  const four: Ranked[] = [...list, { id: 'd', tier: 'D' }];
  expect(say(dropAt(four, 'd', 'a'))).toBe('dS aS bS cA');
  expect(say(dropAt(four, 'a', null))).toBe('bS cA dD aD');
  expect(say(dropAt(four, 'b', 'd'))).toBe('aS cA bA dD');
  // Between A and D its own letter still fits.
  expect(say(dropAt([...list, { id: 'x', tier: 'B' }, { id: 'd', tier: 'D' }], 'x', 'd'))).toBe('aS bS cA xB dD');
  expect(say(dropAt([], 'a', null))).toBe('aS');
});
