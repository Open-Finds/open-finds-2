import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useCloseUp } from './useCloseUp';

const List = ({ ids }: { ids: string[] }) => { const ref = useCloseUp<HTMLUListElement>(); return <ul ref={ref}>{ids.map((id) => <li key={id}>{id}</li>)}</ul>; };
const animate = vi.fn();
beforeEach(() => {
  animate.mockReset(); Object.assign(HTMLElement.prototype, { animate });
  // Each row is 50 high.
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return this.tagName === 'LI' ? [...this.parentElement!.children].indexOf(this) * 50 : 0; });
});
afterEach(() => { vi.restoreAllMocks(); delete (HTMLElement.prototype as Partial<HTMLElement>).animate; });

it('slides what is left into place when one is taken out, and back again for Undo', () => {
  const { rerender } = render(<List ids={['a', 'b', 'c', 'd']} />);
  expect(animate).not.toHaveBeenCalled();
  rerender(<List ids={['a', 'c', 'd']} />);
  expect(animate.mock.calls.map(([frames]) => frames[0].transform)).toEqual(['translateY(50px)', 'translateY(50px)']);
  animate.mockReset();
  rerender(<List ids={['a', 'b', 'c', 'd']} />);
  expect(animate.mock.calls.map(([frames]) => frames[0].transform)).toEqual(['translateY(-50px)', 'translateY(-50px)']);
});

it('does nothing for a new list, or when less motion is wanted', () => {
  const { rerender } = render(<List ids={['a', 'b', 'c', 'd']} />);
  rerender(<List ids={['d']} />);
  expect(animate).not.toHaveBeenCalled();
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  rerender(<List ids={['d', 'e', 'f']} />);
  rerender(<List ids={['f', 'e']} />);
  expect(animate).not.toHaveBeenCalled();
});
