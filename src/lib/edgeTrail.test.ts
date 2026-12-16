import { expect, it, vi } from 'vitest';
import { drawDot, routeThrough } from './edgeTrail';

it('puts the dot where it has got to, past the end too', () => {
  const ctx = { beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), fill: vi.fn(), globalAlpha: 1 };
  const route = routeThrough([[0, 0], [100, 0]]);
  drawDot(ctx as unknown as CanvasRenderingContext2D, route, 40, 'purple', 4);
  drawDot(ctx as unknown as CanvasRenderingContext2D, route, 120, 'purple', 4);
  // The furthest corner each time: 2px ahead of where it has got to.
  expect(Math.max(...ctx.lineTo.mock.calls.map((call) => call[0]))).toBe(122);
  expect(ctx.fill).toHaveBeenCalledTimes(2);
  expect(ctx.globalAlpha).toBe(1);
});
