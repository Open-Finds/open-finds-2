import { expect, it } from 'vitest';
import { coverShops, dropAt, dropIn, inTier, moveOne, nth, putIn, takeOut, type Ranked, type Ranker } from './ranking';

const list: Ranked[] = [{ id: 'a', tier: 'S' }, { id: 'b', tier: 'S' }, { id: 'c', tier: 'A' }];
const say = (l: Ranked[]) => l.map((r) => r.id + r.tier).join(' ');

it('a shop put in a tier goes last in it, and a second tap changes nothing', () => {
  expect(say(putIn(list, 'd', 'S'))).toBe('aS bS dS cA');
  expect(say(putIn(list, 'a', 'D'))).toBe('bS cA aD');
  expect(putIn(list, 'a', 'S')).toBe(list);
  expect(say(takeOut(list, 'b'))).toBe('aS cA');
});

it('one up or down always changes the number, and the letter follows when it must', () => {
  expect(say(moveOne(list, 'b', -1))).toBe('bS aS cA');
  expect(say(moveOne(list, 'c', -1))).toBe('aS cS bS');
  expect(say(moveOne(list, 'b', 1))).toBe('aS cA bA');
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

const person = (id: string, shops: string, host = false): Ranker => ({ id, name: id, me: id === 'me', host, list: shops ? shops.split(' ').map((s) => ({ id: s[0], tier: s[1] as Ranked['tier'] })) : [] });
const top = (rankers: Ranker[], who = 'all') => coverShops(rankers, who).map((c) => `${c.id}${c.spot + 1}${c.by.length ? `:${c.by.map((p) => p.id).join('+')}` : ''}`).join(' ');

it('the cover has everyone’s number 1, then the host’s next ones (founder, 25 Dec)', () => {
  // Three people, three different number 1s.
  expect(top([person('me', 'aS bS', true), person('mia', 'cS aA'), person('ari', 'dB')])).toBe('a1:me c1:mia d1:ari');
  // The same shop is there once, first, with both of them on it.
  expect(top([person('me', 'aS bS cA', true), person('mia', 'bS aA'), person('ari', 'bA')])).toBe('b1:mia+ari a1:me c3');
  // Two people agree: the host's own 2nd and 3rd fill the rest.
  expect(top([person('mia', 'aS cS'), person('me', 'aS bS cA', true)])).toBe('a1:mia+me b2 c3');
  // The host hasn't ranked anything yet.
  expect(top([person('me', '', true), person('mia', 'cS aA')])).toBe('c1:mia a2');
  expect(top([person('me', 'aS bS cA dD', true)])).toBe('a1 b2 c3');
  expect(top([person('me', 'aS bS', true), person('mia', 'cS aA')], 'mia')).toBe('c1 a2');
  expect(top([person('me', '', true)])).toBe('');
});

it('a letter shows each shop once, mine first, with everyone who put it there', () => {
  const rows = inTier([person('me', 'bS aS'), person('mia', 'aS cS dD')], 'S');
  expect(rows.map((r) => `${r.id}:${r.by.map((p) => p.id).join('+')}`)).toEqual(['b:me', 'a:me+mia', 'c:mia']);
});

it('says 1st, 2nd, 3rd, 11th and 21st', () => { expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(nth)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']); });
