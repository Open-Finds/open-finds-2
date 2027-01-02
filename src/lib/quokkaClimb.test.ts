import { expect, it } from 'vitest';
import { climbFrames, landings } from './quokkaClimb';

const from = { x: 180, y: 440 }, to = { x: 300, y: 207 };

it('climbs on the card edges between, and ends in its place', () => {
  // Edges below it, above its place, or too close to bother with are skipped.
  expect(landings(from, to, [207, 330, 330, 425, 560]).map((p) => p.y)).toEqual([330, 207]);
  expect(landings(from, to, [330])).toEqual([{ x: 240, y: 330 }, to]);
  expect(landings(from, to, [])).toHaveLength(2);
  expect(landings({ x: 180, y: 250 }, to, [])).toEqual([to]);
  expect(landings({ x: 180, y: 900 }, to, [300, 400, 500, 600, 700])).toHaveLength(3);
});

it('starts exactly where it stood and lands at rest, with no jump between frames', () => {
  const frames = climbFrames({ ...from, height: 112, lean: 4 }, landings(from, to, [330]), 80);
  expect(frames[0].transform).toBe('translate(-120.0px, 233.0px) rotate(4.0deg) scale(1.400, 1.400)');
  expect(String(frames[frames.length - 1].transform).replace('-0.0', '0.0')).toBe('translate(0.0px, 0.0px) rotate(0.0deg) scale(1.000, 1.000)');
  expect(frames[frames.length - 1].offset).toBe(1);
  const spots = frames.map((f) => String(f.transform).match(/-?[\d.]+/g)!.slice(0, 2).map(Number));
  spots.slice(1).forEach(([x, y], i) => expect(Math.hypot(x - spots[i][0], y - spots[i][1])).toBeLessThan(45));
});
