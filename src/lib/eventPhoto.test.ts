import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), updatePlan: vi.fn() }));
vi.mock('./supabase', () => ({
  supabase: { storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove,
    getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/event-photos/${path}` } }) }) } },
  updatePlan: mocks.updatePlan,
}));
import { clearEventPhoto, setEventPhoto } from './eventPhoto';
import type { Plan } from './supabase';

const plan = { id: '11111111-1111-4111-8111-111111111111', cover_url: 'https://x.supabase.co/storage/v1/object/public/event-photos/11111111-1111-4111-8111-111111111111/old.jpg' } as Plan;
beforeEach(() => {
  mocks.upload.mockReset().mockResolvedValue({ error: null });
  mocks.remove.mockReset().mockResolvedValue({ error: null });
  mocks.updatePlan.mockReset().mockImplementation(async (id, u) => ({ ...plan, id, ...u }));
});

it('uploads into the plan\u2019s own folder, sets it as the cover and tidies the old photo away', async () => {
  const saved = await setEventPhoto(plan, new File(['x'], 'me.jpg', { type: 'image/jpeg' }));
  const path = mocks.upload.mock.calls[0][0] as string;
  expect(path).toMatch(new RegExp(`^${plan.id}/[0-9a-f-]{36}\\.jpg$`));
  expect(saved.cover_url).toContain(path);
  expect(mocks.remove).toHaveBeenCalledWith([`${plan.id}/old.jpg`]);
});

it('refuses files that are not photos', async () => {
  await expect(setEventPhoto(plan, new File(['x'], 'a.pdf', { type: 'application/pdf' }))).rejects.toThrow('Choose a photo.');
  expect(mocks.upload).not.toHaveBeenCalled();
});

it('says so when the upload fails and keeps the old cover', async () => {
  mocks.upload.mockResolvedValue({ error: { message: 'denied' } });
  await expect(setEventPhoto(plan, new File(['x'], 'me.jpg', { type: 'image/jpeg' }))).rejects.toThrow('could not be uploaded');
  expect(mocks.updatePlan).not.toHaveBeenCalled();
});

it('removing goes back to the default picture', async () => {
  const saved = await clearEventPhoto(plan);
  expect(mocks.updatePlan).toHaveBeenCalledWith(plan.id, { cover_url: null });
  expect(saved.cover_url).toBeNull();
});
