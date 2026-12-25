import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Media, VideoPlayer } from './Media';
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

it('has one player open however many videos there are', async () => {
  reply.mockResolvedValue({ ok: true, blob: async () => new Blob(['x']) });
  render(<PhotoViewer photos={['d', 'e', 'f'].map((id) => ({ id, name: `me/${id}.mp4`, url: `https://x.example/${id}.mp4` }))} start={1} about="Ramen" onClose={() => {}} />);
  await waitFor(() => expect(document.querySelectorAll('video')).toHaveLength(1));
  expect(reply).toHaveBeenCalledTimes(1);
});
