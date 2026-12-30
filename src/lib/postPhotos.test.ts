import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('./supabase', () => ({ supabase: { storage: { from: () => store } } }));
import { uploadPostPhotos } from './postPhotos';
import { splitForAlbum } from './albumRoom';

const photos = (n: number) => Array.from({ length: n }, (_, i) => new Blob([`photo ${i}`], { type: 'image/jpeg' }));
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 }); store.upload.mockReset().mockResolvedValue({ error: null }); store.remove.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

it('counts each photo as it arrives', async () => {
  const seen: number[] = [];
  const names = await uploadPostPhotos('me', photos(18), undefined, (n, all) => { expect(all).toBe(18); seen.push(n); });
  expect(new Set(names).size).toBe(18); expect(names[0]).toMatch(/^me\/.+\.jpg$/);
  expect(seen).toEqual(Array.from({ length: 19 }, (_, i) => i));
});

it('tries a lost photo again, and one that had arrived after all counts', async () => {
  store.upload.mockRejectedValueOnce(new Error('too slow')).mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'The resource already exists', statusCode: '409' } });
  await expect(uploadPostPhotos('me', photos(2))).resolves.toHaveLength(2);
  expect(store.remove).not.toHaveBeenCalled();
});

it('when some can’t be sent the others stay, and trying again sends only the rest (founder, 30 Dec 2026: 18 photos failed three times)', async () => {
  const all = photos(6);
  let slow = true;
  store.upload.mockImplementation(async (_: string, blob: Blob) => slow && blob === all[4] ? { error: { message: 'timeout' } } : { error: null });
  await expect(uploadPostPhotos('me', all)).rejects.toThrow(/of 6 are in/);
  expect(store.remove).not.toHaveBeenCalled();
  const before = store.upload.mock.calls.filter(([, b]) => b !== all[4]).map(([, b]) => b);
  slow = false; store.upload.mockClear();
  await expect(uploadPostPhotos('me', all)).resolves.toHaveLength(6);
  for (const [, blob] of store.upload.mock.calls) expect(before).not.toContain(blob);
});

it('one that is refused is not asked again', async () => {
  store.upload.mockResolvedValue({ error: { message: 'too large', statusCode: '413' } });
  await expect(uploadPostPhotos('me', photos(1))).rejects.toThrow('could not be sent');
  expect(store.upload).toHaveBeenCalledTimes(1);
});

it('says what does not fit before anything is sent', () => {
  const file = (type: string) => new File(['x'], 'x', { type }), video = file('video/mp4'), photo = file('image/jpeg');
  expect(splitForAlbum([photo, video, video], 20, 1)).toEqual({ fits: [photo, video], problem: 'Each person can add up to 10 videos to an album, so 1 video is left out.' });
  expect(splitForAlbum([photo, photo], 1, 5).problem).toBe('Only the first 1 are here. You can add more afterwards.');
  expect(splitForAlbum([photo], 0, 5)).toEqual({ fits: [], problem: 'This album is full.' });
  expect(splitForAlbum([photo, video], 20, 5)).toEqual({ fits: [photo, video], problem: '' });
});
