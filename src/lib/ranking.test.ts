import { expect, it } from 'vitest';
import { moveOne, putIn, takeOut, type Ranked } from './ranking';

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
