import { expect, it } from 'vitest';
import { locateFromSaves, suburbOf, suburbsOf } from './suburbs';

const saves = [
  { address: '12 Restwell St, Bankstown NSW 2200', lat: -33.917, lon: 151.034 },
  { address: '3 Macquarie St, Liverpool NSW 2170', lat: -33.92, lon: 150.92 },
  { address: '9 Moore St, Liverpool NSW 2170', lat: -33.93, lon: 150.93 },
  { address: '1 George St, Sydney NSW 2000', lat: null, lon: null },
];

it('reads the suburb from an Australian address', () => {
  expect(suburbOf('12 Restwell St, Bankstown NSW 2200')).toBe('Bankstown');
  expect(suburbOf('Shop 4/88 Smith St, Surry Hills NSW 2010')).toBe('Surry Hills');
  expect(suburbOf('no suburb here')).toBeNull();
  expect(suburbsOf(saves)).toEqual(['Bankstown', 'Liverpool', 'Sydney']);
});
it('places a suburb at the middle of the saves there, ignoring case and saves with no map point', () => {
  expect(locateFromSaves('bankstown', saves)).toEqual({ lat: -33.917, lon: 151.034 });
  const liverpool = locateFromSaves(' Liverpool ', saves)!;
  expect(liverpool.lat).toBeCloseTo(-33.925); expect(liverpool.lon).toBeCloseTo(150.925);
  expect(locateFromSaves('Sydney', saves)).toBeNull();
  expect(locateFromSaves('Parramatta', saves)).toBeNull();
});
