import { afterEach, expect, it, vi } from 'vitest';
import { wiggleRate, wiggleWithSpeed } from './wiggle';

afterEach(() => { delete (document as Partial<Document>).getAnimations; });

it('a slow drag wiggles slowly, a fast one fast, and only the wiggle changes (founder, 25 Dec)', () => {
  const made = (animationName: string) => { const a = { animationName, playbackRate: 1, updatePlaybackRate: vi.fn((r: number) => { a.playbackRate = r; }) }; return a; };
  const wiggle = made('photo-wiggle'), sway = made('photo-sway-card'), other = made('spin');
  document.getAnimations = () => [wiggle, sway, other] as unknown as Animation[];
  const drag = (perFrame: number) => { const step = wiggleWithSpeed(); for (let i = 0; i < 60; i++) step(i * perFrame, 0, i * 16); return wiggle.playbackRate; };
  const still = drag(0), slow = drag(2), fast = drag(14);
  expect(still).toBeCloseTo(wiggleRate(0));
  expect(slow).toBeGreaterThan(still); expect(fast).toBeGreaterThan(slow * 2);
  expect(sway.playbackRate).toBe(fast); expect(other.updatePlaybackRate).not.toHaveBeenCalled();
  expect(wiggleRate(99999)).toBeLessThan(3);
});

it('is quiet where a browser can’t do it', () => { expect(() => wiggleWithSpeed()(1, 1)).not.toThrow(); });
