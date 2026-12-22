import { describe, expect, it } from 'vitest';
import {
  brandKey, brandName, chainTaken, compareVenues, findSamePlace, groupBranches, isBranchGroup, oneBranchEach, otherBranches,
  pairKey, possibleDuplicates, type BranchPlace,
} from './venueBranches';

const mBankstown: BranchPlace = { id: 'm1', name: "McDonald's Bankstown", address: '68 Rickard Rd, Bankstown NSW 2200', lat: -33.9180, lon: 151.0330 };
const mCentral: BranchPlace = { id: 'm2', name: "McDonald's Bankstown Central", address: 'Bankstown Central, North Terrace, Bankstown NSW 2200', lat: -33.9205, lon: 151.0345 };
const mLiverpool: BranchPlace = { id: 'm3', name: "McDonald's Liverpool", address: '1 Macquarie St, Liverpool NSW 2170', lat: -33.9200, lon: 150.9240 };

describe('chains and branches', () => {
  it('reads one chain from branch names', () => {
    expect(brandKey(mBankstown)).toBe('mcdonald');
    expect(brandKey(mCentral)).toBe('mcdonald');
    expect(brandKey(mLiverpool)).toBe('mcdonald');
    expect(brandName(mCentral)).toBe("McDonald's");
  });

  it('tells three McDonald’s apart as branches', () => {
    expect(compareVenues(mBankstown, mCentral)).toBe('branch');
    expect(compareVenues(mBankstown, mLiverpool)).toBe('branch');
  });

  it('two Google places are two places, even close together', () => {
    expect(compareVenues({ ...mBankstown, venue_id: 'g1' }, { ...mBankstown, address: 'Bankstown NSW', venue_id: 'g2' })).toBe('branch');
    expect(compareVenues({ ...mBankstown, venue_id: 'g1' }, { ...mCentral, venue_id: 'g1' })).toBe('same');
  });

  it('an old unchecked save and the Google place are the same place (Aroishi, Taco Supremo)', () => {
    const old = { name: 'Aroishi', address: 'g4/683-689 George St, Haymarket NSW 2000', lat: -33.8800, lon: 151.2040 };
    const google = { name: 'AROISHI', address: 'shop4/683-689 George St, Haymarket NSW 2000', lat: -33.8801, lon: 151.2041, venue_id: 'v' };
    expect(compareVenues(old, google)).toBe('same');
    const taco = { name: 'Taco Supremo', address: '27 Glebe Point Road, Glebe', lat: null, lon: null };
    expect(compareVenues(taco, { name: 'TACO SUPREMO', address: '27 Glebe Point Rd, Glebe NSW 2037', lat: -33.88, lon: 151.19, venue_id: 'v' })).toBe('same');
  });

  it('a vague old address asks rather than guessing', () => {
    expect(compareVenues({ name: 'Darutcha cafe', address: 'Sydney' }, { name: 'Darutcha Cafe', address: '12 Smith St, Sydney NSW 2000' })).toBe('maybe');
  });

  it('chains in other suburbs are branches (SOTEA, Two Sisters Deli)', () => {
    expect(compareVenues(
      { name: 'SOTEA', address: 'Shop 1, 1-3 Railway Parade, Chatswood NSW 2067' },
      { name: 'SOTEA', address: 'Shop 1, 1-3 Burwood Road, Burwood NSW 2134' },
    )).toBe('branch');
  });

  it('suburbs that share only the city are branches (Zheng’s Skewer BBQ)', () => {
    expect(compareVenues({ name: "Zheng's Skewer BBQ", address: 'Eastwood, Sydney NSW' }, { name: "Zheng's Skewer BBQ", address: 'Burwood, Sydney NSW' })).toBe('branch');
  });

  it('two different venues in one building are not related at all (food courts)', () => {
    expect(compareVenues({ name: 'Toya Tento', address: 'Shop 1, 1-3 Burwood Rd, Burwood NSW 2134' }, { name: 'SOTEA', address: 'Shop 1, 1-3 Burwood Road, Burwood NSW 2134' })).toBeNull();
  });

  it('generic names never make a chain', () => {
    expect(brandKey({ name: 'Bankstown Sports Club', address: '8 Greenfield Pde, Bankstown NSW 2200' })).toBe('');
    expect(compareVenues({ name: 'Bankstown Sports Club', address: '8 Greenfield Pde, Bankstown NSW' }, { name: 'Canterbury Sports Club', address: '1 Main St, Canterbury NSW' })).toBeNull();
  });

  it('an exact copy is the same place', () => {
    expect(compareVenues({ name: 'Yeodongsik', address: '15 Railway Parade, Eastwood NSW 2122' }, { name: 'Yeodongsik', address: '15 Railway Parade, Eastwood NSW 2122' })).toBe('same');
  });
});

describe('AI Save: findSamePlace', () => {
  const saved = [
    { id: 'a', name: 'Taco Supremo', address: '27 Glebe Point Road, Glebe', lat: null, lon: null, venue_id: null },
    { id: 'b', name: 'Radio Taco', address: '67 Abercrombie St, Chippendale NSW 2008', lat: -33.89, lon: 151.19, venue_id: 'r' },
  ];

  it('finds an old save of the place being saved', () => {
    const hit = findSamePlace({ name: 'TACO SUPREMO', address: '27 Glebe Point Rd, Glebe NSW 2037', lat: -33.88, lon: 151.19, verified: true }, saved);
    expect(hit?.venue.id).toBe('a');
    expect(hit?.likeness).toBe('same');
  });

  it('leaves a Google place against a Google-linked save to the server', () => {
    expect(findSamePlace({ name: 'Radio Taco', address: '67 Abercrombie St, Chippendale NSW 2008', verified: true }, saved)).toBeNull();
  });

  it('an unchecked save against a Google-linked one still asks', () => {
    expect(findSamePlace({ name: 'Radio Taco', address: '67 Abercrombie Street, Chippendale' }, saved)?.venue.id).toBe('b');
  });

  it('a new branch does not ask', () => {
    expect(findSamePlace({ name: "McDonald's Liverpool", address: mLiverpool.address, lat: mLiverpool.lat, lon: mLiverpool.lon }, [{ ...mBankstown, id: 'm1' }])).toBeNull();
  });
});

describe('Saved Venues', () => {
  const list = [
    { ...mLiverpool, id: 'm3' },
    { id: 'x', name: 'Radio Taco', address: '67 Abercrombie St, Chippendale NSW 2008' },
    { ...mBankstown, id: 'm1' },
    { ...mCentral, id: 'm2' },
  ];

  it('groups a chain into one item at its first branch', () => {
    const out = groupBranches(list);
    expect(out).toHaveLength(2);
    const group = out[0];
    expect(isBranchGroup(group)).toBe(true);
    if (isBranchGroup(group)) {
      expect(group.name).toBe("McDonald's");
      expect(group.venues.map((v) => v.id)).toEqual(['m3', 'm1', 'm2']);
    }
  });

  it('a chain marked "Not the same chain" stays apart', () => {
    expect(groupBranches(list, new Set(['mcdonald']))).toHaveLength(4);
  });

  it('copies of one place are not grouped as branches', () => {
    const copies = [{ id: '1', name: 'Yeodongsik', address: '15 Railway Parade, Eastwood NSW 2122' }, { id: '2', name: 'Yeodongsik', address: '15 Railway Parade, Eastwood NSW 2122' }];
    expect(groupBranches(copies)).toHaveLength(2);
  });

  it('lists possible duplicates, minus pairs kept', () => {
    const saved = [
      { id: '1', name: 'Yeodongsik', address: '15 Railway Parade, Eastwood NSW 2122', created_at: '2026-08-14T09:40:57Z' },
      { id: '2', name: 'Yeodongsik', address: '15 Railway Parade, Eastwood NSW 2122', created_at: '2026-08-14T09:41:04Z' },
      { ...mBankstown, id: 'm1', created_at: '2026-01-01' },
      { ...mLiverpool, id: 'm3', created_at: '2026-01-02' },
    ];
    expect(possibleDuplicates(saved).map(([a, b]) => [a.id, b.id])).toEqual([['1', '2']]);
    expect(possibleDuplicates(saved, new Set([pairKey({ id: '2' }, { id: '1' })]))).toEqual([]);
  });

  it('lists other branches nearest first', () => {
    const others = otherBranches({ ...mBankstown, id: 'm1' }, list);
    expect(others.map((v) => v.id)).toEqual(['m2', 'm3']);
    expect(others[0].km).toBeLessThan(1);
  });
});

describe('Randomise', () => {
  it('keeps only the nearest branch of a chain', () => {
    const pool = [mLiverpool, { name: 'Radio Taco', address: '67 Abercrombie St, Chippendale NSW 2008' }, mBankstown, mCentral];
    const near = oneBranchEach(pool, { lat: -33.9181, lon: 151.0331 });
    expect(near.map((v) => v.name)).toEqual(['Radio Taco', "McDonald's Bankstown"]);
  });

  it('never two of one chain in a plan', () => {
    expect(chainTaken(mLiverpool, [mBankstown])).toBe(true);
    expect(chainTaken(mLiverpool, [{ name: 'Radio Taco', address: 'Chippendale' }])).toBe(false);
  });
});

describe('Switch branch', () => {
  it('lists your own branches and other people’s, once each, nearest first, never this venue', async () => {
    const { switchableBranches } = await import('./venueBranches');
    const mine = [{ ...mCentral, id: 'm2' }];
    const shared = [{ ...mCentral, id: 'v2' }, { ...mLiverpool, id: 'v3' }, { ...mBankstown, id: 'v1' }];
    const list = switchableBranches({ ...mBankstown, id: 'm1' }, mine, shared);
    expect(list.map((v) => v.id)).toEqual(['m2', 'v3']);
  });
});
