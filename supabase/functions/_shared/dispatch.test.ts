import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
vi.mock('./webpush.ts', () => ({ sendPush: push }));

type Row = Record<string, unknown>;
/** A small stand-in for the notifications queue and the switches. */
function queue(notes: Row[], settings: Row[] = []) {
  const updates: { state: string; ids: string[] }[] = [];
  const db = {
    updates,
    from: (table: string) => {
      const rows = table === 'notifications' ? notes : settings;
      let filtered = [...rows];
      let patch: Row | null = null;
      let ids: string[] = [];
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => { filtered = filtered.filter((r) => r[k] === v); return q; },
        lte: (k: string, v: string) => { filtered = filtered.filter((r) => String(r[k]) <= v); return q; },
        in: (k: string, v: string[]) => { if (patch) ids = v; filtered = filtered.filter((r) => v.includes(r[k] as string)); return q; },
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({ data: filtered[0] ?? null, error: null }),
        update: (p: Row) => { patch = p; return q; },
        then: (resolve: (v: unknown) => unknown) => {
          if (patch) {
            const hit = notes.filter((r) => ids.includes(r.id as string) && r.push_state === 'pending');
            hit.forEach((r) => Object.assign(r, patch));
            updates.push({ state: patch.push_state as string, ids: hit.map((r) => r.id as string) });
            return Promise.resolve(resolve({ data: hit.map((r) => ({ id: r.id })), error: null }));
          }
          return Promise.resolve(resolve({ data: filtered, error: null }));
        },
      };
      return q;
    },
  };
  return db;
}

const noon = new Date('2026-12-22T02:00:00Z'); // 1pm in Sydney
const midnight = new Date('2026-12-22T13:30:00Z'); // 12:30am in Sydney
const note = (id: string, extra: Row = {}): Row => ({ id, user_id: 'u1', type: 'plan_changed', title: 'Dinner moved', body: 'Now Sat 3 Jan. Still in?',
  data: { plan_id: 'p1' }, group_key: null, push_after: '2026-12-22T01:59:00Z', push_state: 'pending', ...extra });

beforeEach(() => { push.mockReset(); push.mockResolvedValue({ sent: 1, failed: 0, total: 1 }); });

describe('sending waiting notifications', () => {
  it('sends a waiting plan change once, opening the plan', async () => {
    const { dispatchPending } = await import('./dispatch');
    const db = queue([note('a')]);
    expect(await dispatchPending(db as never, noon)).toMatchObject({ sent: 1 });
    expect(push).toHaveBeenCalledWith(db, ['u1'], { title: 'Dinner moved', body: 'Now Sat 3 Jan. Still in?', data: { plan_id: 'p1', url: '/#/plan/p1' } });
    expect(await dispatchPending(db as never, noon)).toMatchObject({ sent: 0 });
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('turns three answers into one "3 people replied"', async () => {
    const { dispatchPending } = await import('./dispatch');
    const rsvp = (id: string, title: string) => note(id, { type: 'rsvp', title, body: '', group_key: 'rsvp:p1' });
    const db = queue([rsvp('a', 'Sam is coming!'), rsvp('b', 'Alex can\'t make it'), rsvp('c', 'Jo is coming!')]);
    await dispatchPending(db as never, noon);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][2]).toMatchObject({ title: '3 people replied', body: 'Sam is coming, Alex can\'t make it, Jo is coming' });
  });

  it('holds everything but event-day reminders in quiet hours', async () => {
    const { dispatchPending } = await import('./dispatch');
    const db = queue([note('a'), note('b', { type: 'event_soon', title: 'Drinks starts soon', data: { plan_id: 'p2', urgent: true } })]);
    expect(await dispatchPending(db as never, midnight)).toMatchObject({ sent: 1, held: 1 });
    expect(push.mock.calls[0][2].title).toBe('Drinks starts soon');
  });

  it('follows the switches: main switch and each group', async () => {
    const { dispatchPending } = await import('./dispatch');
    const db = queue([note('a'), note('b', { user_id: 'u2', type: 'friend_request', title: 'New friend request' })],
      [{ user_id: 'u1', push_on: false }, { user_id: 'u2', push_on: true, friends: false }]);
    expect(await dispatchPending(db as never, noon)).toMatchObject({ sent: 0, off: 2 });
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps the weekend nudge off unless switched on, and drops day-old notices', async () => {
    const { dispatchPending } = await import('./dispatch');
    const db = queue([note('a', { type: 'weekend_nudge' }), note('b', { push_after: '2026-12-20T00:00:00Z' })]);
    expect(await dispatchPending(db as never, noon)).toMatchObject({ sent: 0, off: 1, skipped: 1 });
  });

  it('never sends a tap to another site', async () => {
    const { urlFor } = await import('./dispatch');
    expect(urlFor('plan_changed', { url: 'https://evil.example', plan_id: 'p' })).toBe('/#/plan/p');
    expect(urlFor('friend_request', { url: '//evil.example' })).toBe('/#/friends');
    expect(urlFor('post_comment', {})).toBe('/#/discover');
  });
});
