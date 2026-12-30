import { expect, it } from 'vitest';
import { onePerPerson } from './guestList';

const row = (id: string, auth_uid: string | null, created_at: string, is_host = false) => ({ id, auth_uid, created_at, is_host });

it('keeps the newest answer of a signed-in person, and never joins two people without an account', () => {
  const list = [row('h', 'rob', '1', true), row('a1', 'mel', '2'), row('g1', null, '3'), row('g2', null, '4'), row('a2', 'mel', '5'), row('h2', 'rob', '6')];
  expect(onePerPerson(list).map((r) => r.id)).toEqual(['h', 'a2', 'g1', 'g2']);
});
