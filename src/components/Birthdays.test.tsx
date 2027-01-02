import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ insert: vi.fn(), upsert: vi.fn(), update: vi.fn(), upload: vi.fn(), remove: vi.fn(), fail: false }));
vi.mock('../lib/postPhotos', () => ({
  smallerPhoto: async (f: File) => f, uploadPostPhotos: db.upload, removePostPhotos: db.remove,
  postPhotoLinks: async (names: string[]) => names.map((n) => `https://x.example/${n}`),
}));
vi.mock('../lib/supabase', () => {
  const done = () => { const out = { data: [{ id: 'b1' }], error: db.fail ? { message: 'no' } : null }; const q = { eq: () => q, select: () => q, maybeSingle: async () => ({ data: null, error: null }), then: (ok: (v: unknown) => unknown) => Promise.resolve(out).then(ok) }; return q; };
  return { supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) },
    from: () => ({ select: done, delete: done, insert: (row: unknown) => { db.insert(row); return done(); }, update: (row: unknown) => { db.update(row); return done(); }, upsert: (row: unknown) => { db.upsert(row); return done(); } }) } };
});
import { BirthdaysWindow, BirthdayWindow } from './Birthdays';
import type { Birthday } from '../lib/sharedCalendar';

const mia: Birthday = { id: 'b1', friend_id: null, name: 'Mia', day: 17, month: 10, year: null, note: '', remind: ['week'], photo: null };
const file = new File(['x'], 'mia.png', { type: 'image/png' });
beforeEach(() => {
  vi.clearAllMocks(); db.fail = false; db.upload.mockResolvedValue(['me/new.jpg']); db.remove.mockResolvedValue(undefined);
  URL.createObjectURL = () => 'blob:mia'; URL.revokeObjectURL = () => {};
});
const open = (person: Birthday) => { const on = { onChanged: vi.fn(), onClose: vi.fn() }; render(<BirthdayWindow person={person} today="2027-01-02" {...on} />); return on; };

it('a photo is saved as soon as it is chosen, and the one before it goes (founder, 2 Jan 2027)', async () => {
  const { onChanged } = open({ ...mia, photo: 'me/old.jpg' });
  await userEvent.upload(screen.getByLabelText('Change photo'), file);
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
  expect(db.update).toHaveBeenCalledWith({ photo: 'me/new.jpg' });
  expect(db.remove).toHaveBeenCalledWith(['me/old.jpg']);
  await waitFor(() => expect(screen.getByRole('img', { name: 'Mia' })).toHaveAttribute('src', 'https://x.example/me/new.jpg'));
});

it("a friend's gets my own photo, without touching their name, day, my note or reminder", async () => {
  open({ ...mia, friend_id: 'f1' });
  await userEvent.upload(screen.getByLabelText('Add a photo'), file);
  await waitFor(() => expect(db.upsert).toHaveBeenCalledWith({ user_id: 'me', friend_id: 'f1', photo: 'me/new.jpg' }));
});

it('a photo that could not be saved is taken back, and the old one stays', async () => {
  db.fail = true;
  open({ ...mia, photo: 'me/old.jpg' });
  await userEvent.upload(screen.getByLabelText('Change photo'), file);
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved');
  expect(db.remove.mock.calls).toEqual([[['me/new.jpg']]]);
  expect(screen.getByRole('button', { name: 'Remove photo' })).toBeEnabled();
});

it('removing one can be undone until the window closes, and a note saved with it never brings it back', async () => {
  const user = userEvent.setup(), { onClose } = open({ ...mia, photo: 'me/old.jpg' });
  await user.click(screen.getByRole('button', { name: 'Remove photo' }));
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  await user.click(screen.getByRole('button', { name: 'Remove photo' }));
  expect(db.update).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Private note'), 'Book');
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(db.update.mock.calls[0]).toEqual([{ photo: null }]);
  expect(db.update.mock.calls[1][0]).not.toHaveProperty('photo');
  expect(db.remove).toHaveBeenCalledWith(['me/old.jpg']);
});

it('somebody new can have one from the start', async () => {
  const user = userEvent.setup(), onClose = vi.fn();
  render(<BirthdaysWindow people={[]} today="2027-01-02" on="2027-05-03" adding onOpen={vi.fn()} onChanged={vi.fn()} onClose={onClose} />);
  await user.type(screen.getByLabelText('Name'), 'Mum');
  await user.upload(screen.getByLabelText('Add a photo'), file);
  await screen.findByLabelText('Change photo');
  await user.click(screen.getByRole('button', { name: 'Add birthday' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ name: 'Mum', day: 3, month: 5, photo: 'me/new.jpg' }));
});
