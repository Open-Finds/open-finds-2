import { beforeEach, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';

const mocks = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), updateUser: vi.fn() }));
const base = 'https://x.supabase.co/storage/v1/object/public/profile-photos/';
vi.mock('./supabase', () => ({
  supabase: {
    auth: { updateUser: mocks.updateUser },
    storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove, getPublicUrl: (path: string) => ({ data: { publicUrl: base + path } }) }) },
  },
}));
import { clearProfilePhoto, profilePhotoUrl, setProfilePhoto } from './profilePhoto';

const user = { id: 'me', user_metadata: { profile_photo: `${base}me/old.jpg`, avatar_url: 'https://google.example/me.png' } } as unknown as User;
const photo = new File(['original with its location'], 'me.jpg', { type: 'image/jpeg' });
const redrawn = new Blob(['small'], { type: 'image/jpeg' });

beforeEach(() => {
  mocks.upload.mockReset().mockResolvedValue({ error: null });
  mocks.remove.mockReset().mockResolvedValue({ error: null });
  mocks.updateUser.mockReset().mockResolvedValue({ error: null });
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 800, height: 600 })));
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ fillRect: vi.fn(), drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = vi.fn((done: BlobCallback) => done(redrawn)) as never;
});

it('shows their own photo before the Google one, and only from a secure address', () => {
  expect(profilePhotoUrl(user)).toBe(`${base}me/old.jpg`);
  expect(profilePhotoUrl({ user_metadata: { avatar_url: 'https://google.example/me.png' } })).toBe('https://google.example/me.png');
  expect(profilePhotoUrl({ user_metadata: { profile_photo: 'javascript:alert(1)' } })).toBeNull();
  expect(profilePhotoUrl(null)).toBeNull();
});

it('sends only the re-drawn copy, to their own folder, then tidies the old one away', async () => {
  await setProfilePhoto(user, photo);
  const [path, sent] = mocks.upload.mock.calls[0];
  expect(path).toMatch(/^me\/[0-9a-f-]{36}\.jpg$/);
  expect(sent).toBe(redrawn);
  expect(mocks.updateUser).toHaveBeenCalledWith({ data: { profile_photo: base + path } });
  expect(mocks.remove).toHaveBeenCalledWith(['me/old.jpg']);
});

it('never falls back to sending the original when the photo cannot be opened', async () => {
  vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('unreadable'); }));
  await expect(setProfilePhoto(user, photo)).rejects.toThrow('could not be opened');
  expect(mocks.upload).not.toHaveBeenCalled();
});

it('keeps the old photo when saving fails', async () => {
  mocks.upload.mockResolvedValueOnce({ error: { message: 'denied' } });
  await expect(setProfilePhoto(user, photo)).rejects.toThrow('could not be saved');
  expect(mocks.updateUser).not.toHaveBeenCalled();
  mocks.updateUser.mockResolvedValueOnce({ error: { message: 'offline' } });
  await expect(setProfilePhoto(user, photo)).rejects.toThrow('could not be saved');
  expect(mocks.remove).not.toHaveBeenCalledWith(['me/old.jpg']);
});

it('removing goes back to the Google picture', async () => {
  await clearProfilePhoto(user);
  expect(mocks.updateUser).toHaveBeenCalledWith({ data: { profile_photo: null } });
  expect(mocks.remove).toHaveBeenCalledWith(['me/old.jpg']);
});
