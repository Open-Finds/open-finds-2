import { expect, it } from 'vitest';
import { googlePhoto } from '../../api/_recommendation.js';
import { isPlacePhoto } from './placePhoto';

const own = 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg';
it('shows Google’s photos and the pictures an admin picked, in the app and in link previews', () => {
  for (const url of ['https://lh3.googleusercontent.com/x', own]) { expect(isPlacePhoto(url)).toBe(true); expect(googlePhoto(url)).toBe(url); }
});
it('shows nothing from anywhere else, other buckets included', () => {
  for (const url of [null, '', 'https://evil.example/x.jpg', own.replace('crpk', 'evil'), own.replace('place-photos', 'event-photos'), own.replace('.co/', '.co.evil.example/'), own.replace('https', 'http')]) {
    expect(isPlacePhoto(url)).toBe(false); expect(googlePhoto(url)).toBeNull();
  }
  expect(googlePhoto(own.replace(/[^/]+\/[^/]+$/, '../event-photos/x.jpg'))).toBeNull();
});
