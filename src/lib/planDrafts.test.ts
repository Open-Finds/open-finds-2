import { beforeEach, expect, it } from 'vitest';
import { NO_DATE } from './noDate';
import { draftCard, dropDraft, isWorthKeeping, keepDraft, readDrafts, type KeptDraft } from './planDrafts';
import { emptyDetails, emptyDraft, plannerReducer, type PlannerVenue } from './planner';
import { setDayCount } from './trip';

const DAY = 24 * 60 * 60 * 1000;
const venue = (n: number): PlannerVenue => ({ id: String(n), name: `Place ${n}`, address: `${n} Test Rd`, category: 'food', source: 'saved', link: null, lat: null, lon: null, tags: [], entityKind: 'venue' });
const draft = (draftId: string, date = ''): KeptDraft => ({ ...emptyDraft(), draftId, details: { ...emptyDetails(), date }, flow: { span: true, when: true } });
const ids = (owner = 'me', now?: Date) => readDrafts(owner, now).map((d) => d.draftId);
beforeEach(() => localStorage.clear());

it('keeps several apart, each for its own account', () => {
  keepDraft('me', draft('a', '2099-01-09')); keepDraft('me', draft('b')); keepDraft('you', draft('c'));
  keepDraft('me', { ...draft('a', '2099-01-09'), mood: 'changed' });
  expect(ids().sort()).toEqual(['a', 'b']); expect(ids('you')).toEqual(['c']);
  dropDraft('me', 'a'); expect(ids()).toEqual(['b']);
});

it('goes when its day has passed, or 30 days after the last change without a date', () => {
  keepDraft('me', draft('dated', '2099-01-09')); keepDraft('me', draft('undated'));
  expect(ids('me', new Date(Date.now() + 29 * DAY))).toEqual(['dated', 'undated']);
  expect(ids('me', new Date(Date.now() + 31 * DAY))).toEqual(['dated']);
  expect(ids('me', new Date(2099, 0, 9, 23))).toEqual(['dated']); expect(ids('me', new Date(2099, 0, 10))).toEqual([]);
});

it('is worth keeping from a date or places, not from opening Create plan or tapping Plan on one place', () => {
  const empty = { ...emptyDraft(), flow: { when: true } }, one = { ...plannerReducer(emptyDraft(), { type: 'add', venue: venue(1) }), flow: { span: true } };
  expect(isWorthKeeping(empty)).toBe(false); expect(isWorthKeeping(one)).toBe(false);
  expect(isWorthKeeping(draft('a', '2099-01-09'))).toBe(true); expect(isWorthKeeping(plannerReducer(one, { type: 'add', venue: venue(2) }))).toBe(true);
});

it('brings over the one draft kept before, once, even when it is older than a day', () => {
  const old = { ...plannerReducer(emptyDraft(), { type: 'add', venue: venue(1) }), savedAt: Date.now() - 3 * DAY };
  localStorage.setItem('unsaved:planner:me', JSON.stringify(old));
  const [first] = readDrafts('me');
  expect(first.stops).toHaveLength(1); expect(isWorthKeeping(first)).toBe(true);
  expect(localStorage.getItem('unsaved:planner:me')).toBeNull(); expect(ids()).toEqual([first.draftId]);
});

it('survives damaged storage', () => {
  localStorage.setItem('unsaved:plan-drafts:me', '{oops'); localStorage.setItem('unsaved:planner:me', '{oops');
  expect(readDrafts('me')).toEqual([]);
});

it('says its days, its places and a name', () => {
  expect(draftCard(setDayCount(draft('a', '2099-01-09'), 3) as KeptDraft)).toMatchObject({ title: '3-day trip', dates: ['2099-01-09', '2099-01-10', '2099-01-11'], places: 0 });
  expect(draftCard({ ...draft('b'), stops: plannerReducer(emptyDraft(), { type: 'add', venue: venue(1) }).stops })).toMatchObject({ title: 'Out with Place 1', date: NO_DATE, dates: [], places: 1 });
});
