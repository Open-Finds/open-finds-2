import { beforeEach, expect, it } from 'vitest';
import type { FriendActivity } from './supabase';
import { daySpan, latestRecap, markSeen, mosaic, newPhotos, startSeen } from './albums';
import { cameraTime, takenAt } from './photoTime';
import { resetCacheForTests } from './cache';

beforeEach(() => { localStorage.clear(); resetCacheForTests(); });
const album = (id: string, by: string[], over: Partial<FriendActivity> = {}) => ({
  item_id: id, user_id: 'me', display_name: 'Robin', kind: 'post', title: id, name: id, happened_at: '2026-12-20T09:00:00Z', is_own: true,
  album: by.map((b, i) => ({ id: `${id}${i}`, photo: `${b}/${id}${i}.jpg`, by: b, can_remove: false })), people: [{ id: 'mia', name: 'Mia' }], stops: [], ...over }) as unknown as FriendActivity;

it('fills whole rows of three, whatever the number of photos', () => {
  for (let n = 0; n <= 50; n++) {
    const sizes = mosaic(n);
    expect(sizes).toHaveLength(n);
    expect(sizes.reduce((sum, s) => sum + s.w * s.h, 0) % 3).toBe(0);
  }
});

it('counts what mates added since I looked, and nothing the first time the page is used', () => {
  const old = album('a', ['Mia', 'You']);
  startSeen([old]);
  expect(newPhotos(old)).toBe(0);
  const grown = album('a', ['Mia', 'You', 'Mia', 'You', 'Mia']);
  expect(newPhotos(grown)).toBe(2);
  expect(newPhotos(album('b', ['Mia']))).toBe(1);
  markSeen(grown);
  expect(newPhotos(grown)).toBe(0);
  // The host moved the photos: nothing in it is new (25 Dec 2026).
  expect(newPhotos({ ...grown, album: [...grown.album!].reverse() })).toBe(0);
  // The last one I saw was removed: counted instead.
  expect(newPhotos(album('a', ['Mia', 'You', 'Mia']))).toBe(0);
});

it('makes the recap from the newest month with friends: days, places and people counted once', () => {
  const place = { name: 'Ramen Lane', address: '1 A St' };
  const items = [album('a', ['Mia', 'You'], { stops: [place] as never }), album('b', ['Mia'], { stops: [place] as never }), album('alone', ['You'], { people: [], happened_at: '2027-01-20T00:00:00Z' }),
    album('old', ['Mia'], { happened_at: '2026-11-05T01:00:00Z' })];
  expect(latestRecap(items, [{ post_id: 'b', day: '2026-12-14T02:00:00Z', plan_id: null }], 'me', new Date('2026-12-25T00:00:00Z')))
    .toEqual({ month: 'December', days: 2, places: 1, mates: 1, photos: ['Mia/a0.jpg', 'Mia/b0.jpg', 'You/a1.jpg'] });
  expect(latestRecap([items[2]], [], 'me')).toBeNull();
});

/** A tiny JPEG with only what a camera writes about when. */
function jpeg(text: string) {
  const tiff = new Uint8Array(64), v = new DataView(tiff.buffer);
  v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, 8, true); v.setUint16(8, 1, true);
  v.setUint16(10, 0x8769, true); v.setUint16(12, 4, true); v.setUint32(14, 1, true); v.setUint32(18, 26, true);
  v.setUint16(26, 1, true); v.setUint16(28, 0x9003, true); v.setUint16(30, 2, true); v.setUint32(32, 20, true); v.setUint32(36, 44, true);
  [...text].forEach((c, i) => { tiff[44 + i] = c.charCodeAt(0); });
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 72, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff, 0xff, 0xda]);
}

it('reads when a photo was taken, and says nothing rather than guess', async () => {
  expect(cameraTime(jpeg('2026:12:20 19:12:05'))).toEqual(new Date(2026, 11, 20, 19, 12, 5));
  expect(cameraTime(jpeg('0000:00:00 00:00:00'))).toBeNull();
  expect(cameraTime(jpeg('2026:12:20 19:12:05').slice(0, 40))).toBeNull();
  expect(cameraTime(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  const now = Date.now();
  expect(await takenAt(new File(['x'], 'a.png', { type: 'image/png', lastModified: now - 5000 }), now)).toBeNull();
  expect(await takenAt(new File(['x'], 'a.png', { type: 'image/png', lastModified: now - 9e6 }), now)).toBe(new Date(now - 9e6).toISOString());
});

it('says the days an album covers in as few words as it can', () => {
  const now = new Date('2026-12-26T12:00:00'), span = (...days: string[]) => daySpan(days.map((d) => `${d}T12:00:00`), now);
  expect(span('2026-12-11')).toBe('Fri 11 Dec');
  expect(span('2026-12-20', '2026-12-11')).toBe('11 to 20 Dec');
  expect(span('2026-11-28', '2026-12-03')).toBe('28 Nov to 3 Dec');
  expect(span('2025-12-30', '2026-01-02')).toBe('30 Dec 2025 to 2 Jan 2026');
  expect(span('2025-03-01', '2025-03-04')).toBe('1 to 4 Mar 2025');
});
