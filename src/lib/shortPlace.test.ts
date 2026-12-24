import { expect, it } from 'vitest';
import { shortPlace, suburbOf } from './shortPlace';

it('finds the suburb, with and without the country', () => {
  expect(shortPlace('12 King St, Newtown NSW 2042, Australia')).toBe('Newtown NSW 2042');
  expect(suburbOf('12 King St, Newtown NSW 2042, Australia')).toBe('Newtown');
  expect(suburbOf('25 Great Western Hwy, Oxley Park NSW 2760')).toBe('Oxley Park');
});

it('is not fooled by a building name before the suburb (founder, 25 Dec)', () => {
  expect(shortPlace('G05, Emerald Sq, Burwood NSW 2134')).toBe('Burwood NSW 2134');
  expect(suburbOf('G05, Emerald Sq, Burwood NSW 2134')).toBe('Burwood');
});

it('leaves other places as they are', () => {
  expect(suburbOf('3 branches')).toBe('3 branches');
  expect(suburbOf('1 Le Loi, District 1, Vietnam')).toBe('District 1');
  expect(suburbOf('')).toBe('');
});
