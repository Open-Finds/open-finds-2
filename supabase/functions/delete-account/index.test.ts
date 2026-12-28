import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn(), limit: vi.fn() }));
vi.mock('../_shared/auth.ts', () => ({ requireUser: mocks.auth, serviceClient: mocks.db }));
vi.mock('../_shared/ratelimit.ts', () => ({ consumeRateLimit: mocks.limit }));

const me = '11111111-1111-4111-8111-111111111111', someone = '22222222-2222-4222-8222-222222222222';
let handler: (req: Request) => Promise<Response>, blocked: string | null, list: { bucket: string; path: string }[], broken: boolean;
const rpc = vi.fn(), remove = vi.fn(), off = vi.fn();
const ask = (body: unknown) => handler(new Request('http://localhost/delete-account', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(async () => {
  vi.resetModules(); rpc.mockReset(); remove.mockReset(); off.mockReset();
  blocked = null; broken = false; list = [{ bucket: 'post-photos', path: `${me}/` }, { bucket: 'place-photos', path: 'x/cover.jpg' }];
  mocks.auth.mockReset().mockResolvedValue({ ok: true, user: { id: me } });
  mocks.limit.mockReset().mockResolvedValue({ allowed: true, retryAfter: 0 });
  rpc.mockImplementation(async (name: string) => name === 'account_deletion_check' ? { data: { blocked, plans: 2, albums_passed_on: 1 }, error: null } : { data: null, error: broken ? new Error('no') : null });
  remove.mockResolvedValue({ error: null });
  mocks.db.mockReturnValue({
    rpc,
    from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: list, error: null }) }) }), delete: () => ({ eq: (_: string, bucket: string) => ({ eq: async (_k: string, path: string) => { off(bucket, path); return { error: null }; } }) }) }),
    storage: { from: (bucket: string) => ({
      list: async (folder: string) => ({ data: folder === me ? [{ id: '1', name: 'a.jpg' }, { id: null, name: 'more' }] : folder === `${me}/more` ? [{ id: '2', name: 'b.mp4' }] : [], error: null }),
      remove: (files: string[]) => remove(bucket, files) }) },
  });
  handler = (await import('./index')).handleRequest;
});

it('refuses anyone who is not signed in, before touching anything', async () => {
  mocks.auth.mockResolvedValue({ ok: false, status: 401, error: 'Authentication required' });
  expect((await ask({ action: 'delete', confirm: 'DELETE' })).status).toBe(401);
  expect(rpc).not.toHaveBeenCalled();
});

it('only ever deletes the person who is signed in, whoever the request names', async () => {
  expect((await ask({ action: 'delete', confirm: 'DELETE', user_id: someone, p_user: someone })).status).toBe(200);
  expect(rpc.mock.calls.map(([, args]) => args)).toEqual([{ p_user: me }, { p_user: me }]);
});

it('needs the typed word, and an action it knows', async () => {
  for (const body of [{ action: 'delete' }, { action: 'delete', confirm: 'delete' }, { action: 'wipe' }, null]) expect((await ask(body)).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it('looking changes nothing', async () => {
  expect(await (await ask({ action: 'check' })).json()).toEqual({ blocked: null, plans: 2, albums_passed_on: 1 });
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(remove).not.toHaveBeenCalled();
});

it('stops when something has to be settled first', async () => {
  blocked = 'subscription';
  const res = await ask({ action: 'delete', confirm: 'DELETE' });
  expect(res.status).toBe(409);
  expect((await res.json()).blocked).toBe('subscription');
  expect(rpc).not.toHaveBeenCalledWith('delete_account', expect.anything());
});

it('removes their photos, folders too, and keeps on the list what could not be removed', async () => {
  remove.mockImplementation(async (bucket: string) => ({ error: bucket === 'place-photos' ? new Error('busy') : null }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await (await ask({ action: 'delete', confirm: 'DELETE' })).json()).toEqual({ deleted: true });
  expect(remove).toHaveBeenCalledWith('post-photos', [`${me}/a.jpg`, `${me}/more/b.mp4`]);
  expect(off.mock.calls).toEqual([['post-photos', `${me}/`]]);
});

it('never empties a whole bucket', async () => {
  list = [{ bucket: 'post-photos', path: '/' }];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await ask({ action: 'delete', confirm: 'DELETE' });
  expect(remove).not.toHaveBeenCalled();
});

it('removes no photos when the account could not be deleted, and says so', async () => {
  broken = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const res = await ask({ action: 'delete', confirm: 'DELETE' });
  expect(res.status).toBe(500);
  expect((await res.json()).error).toMatch(/Nothing was changed/);
  expect(remove).not.toHaveBeenCalled();
});

it('stops after a few tries', async () => {
  mocks.limit.mockResolvedValue({ allowed: false, retryAfter: 60 });
  expect((await ask({ action: 'delete', confirm: 'DELETE' })).status).toBe(429);
  expect(rpc).not.toHaveBeenCalled();
});
