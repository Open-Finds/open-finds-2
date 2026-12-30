import { afterEach, expect, it, vi } from 'vitest';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('./supabase', () => ({ supabase: { rpc } }));
import { googlePlaceId, sharedPlacePath } from './placeLinks';
import { placeCode, shortPlacePath } from './publicRecommendation.js';
const place = { id: 'v1', name: 'MYUNG JANG KOREAN BBQ & POCHA' }, reel = 'https://www.instagram.com/reel/abc/?igsh=x';
afterEach(() => { vi.useRealTimers(); rpc.mockReset(); });

it('is short, readable and carries the post behind its code', async () => {
  rpc.mockResolvedValue({ data: 'x7k2m', error: null });
  expect(await sharedPlacePath(place, reel)).toBe('/p/myung-jang-korean-bbq-x7k2m');
  expect(rpc).toHaveBeenCalledWith('short_place_link', { p_venue: 'v1', p_post: 'https://www.instagram.com/reel/abc' });
});
it('sends the long link when the short one fails, is odd or takes too long', async () => {
  const long = '/place/v1?post=www.instagram.com/reel/abc';
  rpc.mockResolvedValue({ data: null, error: { message: 'no such function' } });
  expect(await sharedPlacePath(place, reel)).toBe(long);
  rpc.mockRejectedValue(new Error('offline'));
  expect(await sharedPlacePath(place, reel)).toBe(long);
  rpc.mockResolvedValue({ data: '"><script>', error: null });
  expect(await sharedPlacePath(place, reel)).toBe(long);
  vi.useFakeTimers();
  rpc.mockReturnValue(new Promise(() => {}));
  const slow = sharedPlacePath(place, reel);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await slow).toBe(long);
});
it('reads names in other letters, and names with none it can use', () => {
  expect(shortPlacePath('Phở Việt Đức', 'x7k2m')).toBe('/p/pho-viet-duc-x7k2m');
  expect(shortPlacePath("Mary's Pizza", 'x7k2m')).toBe('/p/marys-pizza-x7k2m');
  expect(shortPlacePath('명장', 'x7k2m')).toBe('/p/x7k2m');
});
it('finds the code whatever the words say, and refuses anything else', () => {
  expect(placeCode('myung-jang-x7k2m')).toBe('x7k2m');
  expect(placeCode('x7k2m')).toBe('x7k2m');
  for (const bad of ['', 'pho-vien', 'x-0o1il', 'x7k2m/../', undefined, ['x7k2m']]) expect(placeCode(bad)).toBeNull();
});
it("gives Google's id only when it looks like one", async () => {
  rpc.mockResolvedValue({ data: 'ChIJiSjDMca7EmsR9VsAICWLEvc' });
  expect(await googlePlaceId('v1')).toBe('ChIJiSjDMca7EmsR9VsAICWLEvc');
  rpc.mockResolvedValue({ data: null });
  expect(await googlePlaceId('v1')).toBeNull();
});
