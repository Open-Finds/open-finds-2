import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'me' }, access_token: 'token' } } }) } } }));
import { searchGooglePlaces } from './apiKeys';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fetched = vi.fn();
const ids = () => fetched.mock.calls.map(([, init]) => JSON.parse(init.body).attempt_id);
beforeEach(() => { localStorage.clear(); fetched.mockReset(); vi.stubGlobal('fetch', fetched); });
afterEach(() => { vi.unstubAllGlobals(); });

it('a search box without an attempt id still sends one: staging refused "machi machi" (founder, 25 Dec 2026)', async () => {
  fetched.mockImplementation(async () => reply(200, { candidates: [] }));
  await searchGooglePlaces('machi machi', undefined, null, 5);
  await searchGooglePlaces('machi machi sydney', undefined, null, 5);
  expect(ids()[0]).toMatch(UUID);
  // One visit counts once.
  expect(ids()[1]).toBe(ids()[0]);
});

it('replaces a spent attempt once, and keeps an id it was given', async () => {
  fetched.mockResolvedValueOnce(reply(429, { error: 'Too many requests', code: 'attempt_request_limit' })).mockImplementation(async () => reply(200, { candidates: [] }));
  await searchGooglePlaces('machi machi');
  expect(ids()).toHaveLength(2); expect(ids()[1]).not.toBe(ids()[0]);
  await searchGooglePlaces('machi machi', 'mine');
  expect(ids()[2]).toBe('mine');
});

it('says when only places to go out to are wanted, and not otherwise', async () => {
  fetched.mockImplementation(async () => reply(200, { candidates: [] }));
  await searchGooglePlaces('share value', undefined, null, 5, true);
  await searchGooglePlaces('share value', undefined, null, 5);
  const sent = fetched.mock.calls.map(([, init]) => JSON.parse(init.body));
  expect(sent[0]).toMatchObject({ outings: true }); expect(sent[1]).not.toHaveProperty('outings');
});
