import { expect, it, vi } from 'vitest';
import { drawDot, routeThrough, windowRoute } from './edgeTrail';

it('goes round a window and comes back to the start', () => {
  const route = windowRoute(0, 0, 300, 200, 16);
  const start = route.at(0);
  const lap = route.at(route.length);
  expect(lap.x).toBeCloseTo(start.x);
  expect(lap.y).toBeCloseTo(start.y);
  for (let s = 0; s < route.length; s += 5) {
    const { x, y } = route.at(s);
    expect(x).toBeGreaterThan(-0.01); expect(x).toBeLessThan(300.01);
    expect(y).toBeGreaterThan(-0.01); expect(y).toBeLessThan(200.01);
  }
});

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
