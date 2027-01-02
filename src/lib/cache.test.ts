import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { clearCache, flushCache, hasCached, resetCacheForTests, setCacheOwner, useCachedState } from './cache';

beforeEach(() => { resetCacheForTests(); localStorage.clear(); });

function save(key: string, value: unknown) {
  const { result, unmount } = renderHook(() => useCachedState(key, null as unknown));
  act(() => result.current[1](value));
  flushCache();
  unmount();
}

it('keeps the copy on the phone, so it is there after the app is reopened', () => {
  setCacheOwner('jacky');
  save('home:plans', [{ id: 'p1' }]);
  resetCacheForTests(); // the app closes; memory is gone
  expect(hasCached('home:plans')).toBe(true);
  const { result } = renderHook(() => useCachedState('home:plans', []));
  expect(result.current[0]).toEqual([{ id: 'p1' }]);
});

it('a different account starts empty, and signing out wipes the phone copy', () => {
  setCacheOwner('jacky');
  save('venues', ['a']);
  setCacheOwner('robert');
  expect(hasCached('venues')).toBe(false);
  save('venues', ['b']);
  clearCache();
  resetCacheForTests();
  expect(hasCached('venues')).toBe(false);
  expect(Object.keys(localStorage).filter((k) => k.startsWith('unsaved-cache'))).toEqual([]);
});

it('no session found (an expired sign-in with no signal) does not wipe the copy', () => {
  setCacheOwner('jacky');
  save('venues', ['a']);
  resetCacheForTests();
  setCacheOwner(null);
  setCacheOwner('jacky');
  expect(hasCached('venues')).toBe(true);
});
