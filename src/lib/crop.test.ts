import { expect, it } from 'vitest';
import { cropOf, frameIn, inFrame, viewOf } from './crop';
import { makeRoom } from './videoStore';

const wide = { w: 400, h: 200 }, square = { w: 100, h: 100 };

it('keeps what is in the frame, and never an empty edge', () => {
  expect(cropOf({ x: .5, y: .5, zoom: 1 }, wide, square)).toEqual({ x: .25, y: 0, w: .5, h: 1 });
  // Dragged far past the side: it stops there.
  expect(cropOf({ x: 9, y: -9, zoom: 2 }, wide, square)).toEqual({ x: .75, y: 0, w: .25, h: .5 });
  expect(inFrame({ x: .5, y: .5, zoom: .1 }, wide, square).zoom).toBe(1);
  expect(frameIn({ w: 300, h: 100 }, 1)).toEqual(square);
  expect(frameIn({ w: 100, h: 300 }, 2)).toEqual({ w: 100, h: 50 });
});

it('opens again where it was left', () => {
  const view = { x: .6, y: .4, zoom: 2 }, again = viewOf(cropOf(view, wide, square), wide, square);
  expect(again.x).toBeCloseTo(.6); expect(again.y).toBeCloseTo(.4); expect(again.zoom).toBeCloseTo(2);
});

it('videos not watched for the longest make room for new ones', () => {
  expect(makeRoom([['a', 5], ['b', 4], ['c', 3]], 8)).toEqual({ keep: [['b', 4], ['c', 3]], drop: ['a'] });
});
