import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Media, VideoPlayer } from './Media';
import { clearCache } from '../lib/cache';
import { PhotoViewer } from './PhotoViewer';
vi.mock('./PostComments', () => ({ PostComments: () => null }));

const reply = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', reply.mockReset()); URL.createObjectURL = vi.fn(() => 'blob:whole'); URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('a small video is a still, never a player: a dozen players made the one being watched stutter (founder, 25 Dec 2026)', () => {
  const { container } = render(<Media name="me/a.mp4" url="https://x.example/a.mp4" className="" />);
  expect(container.querySelector('video')).toBeNull();
});

it('loads the whole clip before it plays, and plays from the link when that fails', async () => {
  reply.mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['x']) }).mockRejectedValueOnce(new Error('offline'));
  const { rerender, unmount } = render(<VideoPlayer name="me/b.mp4" url="https://x.example/b.mp4" label="The clip" className="" />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading the video');
  await waitFor(() => expect(screen.getByLabelText('The clip')).toHaveAttribute('src', 'blob:whole'));
  rerender(<VideoPlayer name="me/c.mp4" url="https://x.example/c.mp4" label="The clip" className="" />);
  await waitFor(() => expect(screen.getByLabelText('The clip')).toHaveAttribute('src', 'https://x.example/c.mp4'));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:whole');
  unmount();
});

it('a video seen once plays from this phone the next time, though its link is a new one, until I sign out (founder: slow, 25 Dec 2026)', async () => {
  const kept = new Map<string, Response>();
  vi.stubGlobal('caches', { delete: vi.fn(async () => { kept.clear(); return true; }), open: async () => ({ match: async (k: string) => kept.get(k), put: async (k: string, r: { blob: () => Promise<Blob> }) => { const b = await r.blob(); kept.set(k, { blob: async () => b } as Response); }, delete: async (k: string) => kept.delete(k) }) });
  vi.stubGlobal('Response', class { constructor(private body: Blob) {} blob = async () => this.body; });
  reply.mockResolvedValue({ ok: true, blob: async () => new Blob(['x'], { type: 'video/mp4' }) });
  const play = async (link: string) => { const { unmount } = render(<VideoPlayer name="me/k.mp4" url={link} label="The clip" className="" />); await waitFor(() => expect(screen.getByLabelText('The clip')).toHaveAttribute('src', 'blob:whole')); unmount(); };
  await play('https://x.example/k.mp4?1'); await waitFor(() => expect(kept.size).toBe(1));
  await play('https://x.example/k.mp4?2');
  expect(reply).toHaveBeenCalledTimes(1);
  clearCache(); expect(kept.size).toBe(0);
});

it('has one player open however many videos there are', async () => {
  reply.mockResolvedValue({ ok: true, blob: async () => new Blob(['x']) });
  render(<PhotoViewer photos={['d', 'e', 'f'].map((id) => ({ id, name: `me/${id}.mp4`, url: `https://x.example/${id}.mp4` }))} start={1} about="Ramen" onClose={() => {}} />);
  await waitFor(() => expect(document.querySelectorAll('video')).toHaveLength(1));
  expect(reply).toHaveBeenCalledTimes(1);
});
