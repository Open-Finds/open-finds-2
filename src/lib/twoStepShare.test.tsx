import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { Capacitor } from '@capacitor/core';
const mocks = vi.hoisted(() => ({ text: vi.fn(), link: vi.fn(), copy: vi.fn() }));
vi.mock('./invite', () => ({ shareTextOnly: mocks.text, shareOrCopy: mocks.link, copyToClipboard: mocks.copy }));
import { useTwoStepShare } from './twoStepShare';

let visibility: DocumentVisibilityState = 'visible';
const setVisibility = (value: DocumentVisibilityState) => {
  visibility = value;
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  mocks.text.mockReset().mockResolvedValue('shared');
  mocks.link.mockReset().mockResolvedValue('shared');
  mocks.copy.mockReset().mockResolvedValue(true);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('on Android, one tap sends the message, then opens the link share by itself on coming back (founder, 8 Dec)', async () => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  const { result } = renderHook(() => useTwoStepShare());
  let done: Promise<void> = Promise.resolve();
  await act(async () => { done = result.current.start({ title: 'Pho', text: 'Pho — you in?', url: 'https://x.test/e/1' }); });
  expect(mocks.text).toHaveBeenCalledWith('Pho', 'Pho — you in?');
  expect(mocks.link).not.toHaveBeenCalled();
  expect(result.current.stage).toBe('link');
  act(() => setVisibility('hidden'));
  act(() => setVisibility('visible'));
  await act(async () => { await vi.advanceTimersByTimeAsync(500); await done; });
  expect(mocks.link).toHaveBeenCalledWith('Pho', '', 'https://x.test/e/1');
  expect(result.current.stage).toBe('done');
});

it('on Android, cancelling the first share menu (never leaving the app) does not open the second', async () => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  const { result } = renderHook(() => useTwoStepShare());
  await act(async () => { void result.current.start({ title: 'Pho', text: 'Hi', url: 'https://x.test/e/1' }); });
  await act(async () => { await vi.advanceTimersByTimeAsync(61_000); });
  expect(mocks.link).not.toHaveBeenCalled();
  expect(result.current.stage).toBe('link');
  await act(async () => { await result.current.sendLink(); });
  expect(mocks.link).toHaveBeenCalledOnce();
});

it('in a browser, the link waits for a tap, since each share menu needs one', async () => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('web');
  const { result } = renderHook(() => useTwoStepShare());
  await act(async () => { await result.current.start({ title: 'Pho', text: 'Hi', url: 'https://x.test/e/1' }); });
  expect(result.current.stage).toBe('link');
  expect(mocks.link).not.toHaveBeenCalled();
});

it('cancelling the message stops there, and with no share menu at all it copies message and link together', async () => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('web');
  const { result } = renderHook(() => useTwoStepShare());
  mocks.text.mockResolvedValueOnce('cancelled');
  await act(async () => { await result.current.start({ title: 'Pho', text: 'Hi', url: 'https://x.test/e/1' }); });
  expect(result.current.stage).toBe('idle');
  mocks.text.mockResolvedValueOnce('copied');
  await act(async () => { await result.current.start({ title: 'Pho', text: 'Hi', url: 'https://x.test/e/1' }); });
  expect(mocks.copy).toHaveBeenCalledWith('Hi\nhttps://x.test/e/1');
  expect(result.current).toMatchObject({ stage: 'done', copied: true });
  expect(mocks.link).not.toHaveBeenCalled();
});

it('an event invite goes as one message with the link in it, in one share menu (founder phone test, 8 Dec: the link was lost)', async () => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  const { result } = renderHook(() => useTwoStepShare({ together: true }));
  await act(async () => { await result.current.start({ title: 'Pho', text: 'Pho — you in?', url: 'https://x.test/e/1' }); });
  expect(mocks.link).toHaveBeenCalledTimes(1);
  expect(mocks.link).toHaveBeenCalledWith('Pho', 'Pho — you in?', 'https://x.test/e/1');
  expect(mocks.text).not.toHaveBeenCalled();
  expect(result.current.stage).toBe('done');
});
