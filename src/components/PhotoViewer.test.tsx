import { expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
vi.mock('./PostComments', () => ({ PostComments: () => null }));
import { PhotoViewer } from './PhotoViewer';

it('opens on the photo that was tapped, not the first one (found 25 Dec 2026)', () => {
  // Each photo sits 300 further along than the one before it.
  const place = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) { return 300 * Array.from(this.parentElement?.children ?? []).indexOf(this); });
  const moved = vi.fn();
  Element.prototype.scrollTo = moved as never;
  render(<PhotoViewer photos={['a', 'b', 'c'].map((id) => ({ id, name: `${id}.jpg`, url: `https://x.example/${id}` }))} start={2} about="Ramen" onClose={() => {}} />);
  expect(moved).toHaveBeenCalledWith({ left: 600, behavior: 'auto' });
  place.mockRestore(); delete (Element.prototype as Partial<Element>).scrollTo;
});
