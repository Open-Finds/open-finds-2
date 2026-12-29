import { expect, it, vi } from 'vitest';
import { shareRequests } from './sharedRequests';

const db = 'https://x.supabase.co/rest/v1';
const as = (who: string, more: RequestInit = {}): RequestInit => ({ headers: { Authorization: `Bearer ${who}` }, ...more });
/** Answers only when told to, with a number that rises for each real request. */
function server() {
  let count = 0;
  const waiting: (() => void)[] = [];
  const send = vi.fn(() => { const n = ++count; return new Promise<Response>((done) => { waiting.push(() => done(new Response(JSON.stringify(n)))); }); });
  return { send, answer: () => waiting.splice(0).forEach((go) => go()) };
}

it('asks once for the same thing at the same moment, and everyone can read the answer', async () => {
  const { send, answer } = server(), ask = shareRequests(send);
  const both = [ask(`${db}/saved_venues`, as('a')), ask(`${db}/saved_venues`, as('a'))];
  answer();
  expect(await Promise.all(both.map(async (r) => (await r).json()))).toEqual([1, 1]);
  expect(send).toHaveBeenCalledTimes(1);
});

it('asks again for a later refresh', async () => {
  const { send, answer } = server(), ask = shareRequests(send);
  const first = ask(`${db}/saved_venues`, as('a')); answer(); await first;
  const second = ask(`${db}/saved_venues`, as('a')); answer();
  expect(await (await second).json()).toBe(2);
});

it('never shares between two people, or between two different questions', async () => {
  const { send, answer } = server(), ask = shareRequests(send);
  const all = [ask(`${db}/saved_venues`, as('a')), ask(`${db}/saved_venues`, as('b')), ask(`${db}/saved_venues`, as('a', { method: 'HEAD' })),
    ask(`${db}/rpc/get_public_profiles`, as('a', { method: 'POST', body: '{"p_ids":["1"]}' })), ask(`${db}/rpc/get_public_profiles`, as('a', { method: 'POST', body: '{"p_ids":["2"]}' }))];
  answer(); await Promise.all(all);
  expect(send).toHaveBeenCalledTimes(5);
});

it('never joins two changes, and a read after a change is never answered from before it', async () => {
  const { send, answer } = server(), ask = shareRequests(send);
  const before = ask(`${db}/saved_venues`, as('a'));
  const save = { method: 'POST', body: '{"name":"Cafe"}' };
  const changes = [ask(`${db}/saved_venues`, as('a', save)), ask(`${db}/saved_venues`, as('a', save)), ask(`${db}/rpc/create_memory`, as('a', save)), ask(`${db}/rpc/create_memory`, as('a', save))];
  const during = ask(`${db}/saved_venues`, as('a'));
  answer(); await Promise.all([before, during, ...changes]);
  expect(send).toHaveBeenCalledTimes(6);
});

it('a failure reaches everyone who asked, and the next ask tries again', async () => {
  const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Response('1')), ask = shareRequests(send);
  const both = await Promise.allSettled([ask(`${db}/plans`, as('a')), ask(`${db}/plans`, as('a'))]);
  expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  expect((await ask(`${db}/plans`, as('a'))).ok).toBe(true);
});
