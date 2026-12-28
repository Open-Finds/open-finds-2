import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rpc: vi.fn(), download: vi.fn(), upload: vi.fn(), remove: vi.fn(), buckets: [] as string[] }));
vi.mock('./supabase', () => ({ supabase: { rpc: db.rpc, auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) },
  storage: { from: (bucket: string) => { db.buckets.push(bucket); return { download: db.download, upload: db.upload, remove: (names: string[]) => db.remove(bucket, names), getPublicUrl: (file: string) => ({ data: { publicUrl: `https://x/${file}` } }) }; } } } }));
vi.mock('./postPhotos', async (original) => ({ ...await original<typeof import('./postPhotos')>(), smallerPhoto: vi.fn(async () => new Blob(['small'], { type: 'image/jpeg' })) }));
import { deleteReview, saveReview, usePicture } from './placeSocial';

const answers: Record<string, unknown> = {};
beforeEach(() => {
  vi.clearAllMocks(); Object.keys(answers).forEach((k) => delete answers[k]);
  db.rpc.mockImplementation(async (name: string) => answers[name] instanceof Error ? { data: null, error: answers[name] } : { data: answers[name] ?? null, error: null });
  db.download.mockResolvedValue({ data: new Blob(['big']), error: null }); db.upload.mockResolvedValue({ error: null }); db.remove.mockResolvedValue({});
});

it('puts a small public copy up under the place, never the person, then makes it the picture', async () => {
  await usePicture({ place_id: 'p1', review_id: 'r1', photo: 'me/a.jpg' });
  const [file] = db.upload.mock.calls[0];
  expect(file).toMatch(/^p1\/[0-9a-f-]{36}\.jpg$/);
  expect(db.rpc).toHaveBeenCalledWith('set_place_picture', { p_review_id: 'r1', p_photo: 'me/a.jpg', p_url: `https://x/${file}` });
});

it('takes the copy away again when it could not be used', async () => {
  answers.set_place_picture = new Error('no');
  await expect(usePicture({ place_id: 'p1', review_id: 'r1', photo: 'me/a.jpg' })).rejects.toThrow();
  expect(db.remove).toHaveBeenCalledWith('place-photos', [db.upload.mock.calls[0][0]]);
});

it('says that its photos may be used, and deleting a review deletes the public copy too', async () => {
  await saveReview('p1', { stars: 5, body: '', kept: [], fresh: [], was: [] });
  expect(db.rpc).toHaveBeenCalledWith('save_place_review', expect.objectContaining({ p_shared: true }));
  answers.delete_place_review = ['me/a.jpg']; answers.place_pictures_to_delete = ['p1/copy.jpg'];
  await deleteReview('r1');
  await vi.waitFor(() => expect(db.remove).toHaveBeenCalledWith('place-photos', ['p1/copy.jpg']));
  expect(db.remove).toHaveBeenCalledWith('review-photos', ['me/a.jpg']);
});
