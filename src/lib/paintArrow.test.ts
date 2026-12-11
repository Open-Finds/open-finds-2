import { expect, it, vi } from 'vitest';
import { ARROW_PX, ARROW_REACH, drawArrow, routeThrough, windowRoute } from './paintArrow';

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

it('wiggles, and stays within its reach', () => {
  const shapeAt = (seconds: number) => {
    const points: [number, number][] = [];
    const ctx = { beginPath: vi.fn(), closePath: vi.fn(), moveTo: vi.fn(), fill: vi.fn(() => { done = true; }), lineTo: (x: number, y: number) => { if (!done) points.push([x, y]); } };
    let done = false;
    drawArrow(ctx as unknown as CanvasRenderingContext2D, routeThrough([[0, 0], [500, 0]]), 300, seconds);
    return points;
  };
  const [first, later] = [shapeAt(0), shapeAt(0.2)];
  expect(first).not.toEqual(later);
  for (const [x, y] of [...first, ...later]) {
    expect(Math.abs(y)).toBeLessThanOrEqual(ARROW_REACH);
    expect(x).toBeGreaterThanOrEqual(300 - ARROW_PX); expect(x).toBeLessThanOrEqual(300);
  }
});
