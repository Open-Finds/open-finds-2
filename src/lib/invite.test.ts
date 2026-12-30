import { afterEach, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { buildInviteMessage, buildResendMessage, getShareUrl, shareOrCopy, shareTextOnly } from './invite';
import type { Plan } from './supabase';
const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('./nativeShare', () => ({ nativeShare: { send } }));

afterEach(() => {
  vi.restoreAllMocks();
  send.mockReset();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(navigator, 'clipboard');
});

it('uses the configured staging host for an Android itinerary link', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://crpkzysdtnoomzimibhe.supabase.co');
  vi.stubEnv('VITE_STAGING_RECOMMENDATION_ORIGIN', 'https://staging.example.test');
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  send.mockResolvedValue(undefined);
  const link = getShareUrl('plan-id');
  // The short event link, whose page gives chat apps the event's photo (founder, 8 Dec).
  expect(link).toBe('https://staging.example.test/e/plan-id');
  await expect(shareOrCopy('Plan', 'Join me', link)).resolves.toBe('shared');
  expect(send).toHaveBeenCalledWith({ text: 'Join me\n' + link });
});

it.each(['', 'https://localhost', 'https://www.theunsaved.app', 'https://127.0.0.1'])(
  'disables itinerary links when the staging origin is unsafe or missing (%s)', origin => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://crpkzysdtnoomzimibhe.supabase.co');
    vi.stubEnv('VITE_STAGING_RECOMMENDATION_ORIGIN', origin);
    expect(getShareUrl('plan-id')).toBe('');
  },
);

it('copies the complete invitation if the Android chooser fails', async () => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  send.mockRejectedValue(new Error('No chooser'));
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const url = 'https://staging.example.test/#/plan/plan-id/rsvp';
  await expect(shareOrCopy('Plan', 'Join me', url)).resolves.toBe('copied');
  expect(writeText).toHaveBeenCalledWith('Join me\n' + url);
});

it('shares words alone on Android, with no link added', async () => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  send.mockResolvedValue(undefined);
  await expect(shareTextOnly('Venue', '  Down?  ')).resolves.toBe('shared');
  expect(send).toHaveBeenCalledWith({ text: 'Down?' });
});

it('copies the words when nothing can share them, and refuses an empty message', async () => {
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('web');
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  await expect(shareTextOnly('Venue', 'Can we try this?')).resolves.toBe('copied');
  expect(writeText).toHaveBeenCalledWith('Can we try this?');
  await expect(shareTextOnly('Venue', '   ')).rejects.toThrow('no message');
});

it('writes the warm invite: name and "you in?", then date and time, then the host (founder, 8 Dec)', () => {
  const plan = { id: 'p1', title: 'Out with Pho Vien', date: '2026-12-12', host_name: 'Robert' } as Plan;
  expect(buildInviteMessage(plan, { time: '18:00' })).toBe('Out with Pho Vien — you in? 🙌\nSat 12 Dec · 6:00 PM\nRobert is hosting. RSVP here 👇');
  expect(buildInviteMessage({ ...plan, date: '2099-12-31' })).toBe('Out with Pho Vien — you in? 🙌\nDate to be decided\nRobert is hosting. RSVP here 👇');
  expect(buildInviteMessage(plan)).toBe('Out with Pho Vien — you in? 🙌\nSat 12 Dec\nRobert is hosting. RSVP here 👇');
});

// The live site is theunsaved.app; www.theunsaved.app was an older, separate site (launch, 10 Dec 2026).
it('live links use theunsaved.app without www', async () => {
  const { APP_URL } = await import('./invite');
  const { recommendationOrigin } = await import('./publicRecommendation.js');
  expect(APP_URL).toBe('https://theunsaved.app');
  expect(recommendationOrigin(false, undefined, undefined)).toBe('https://theunsaved.app');
});

it('sends the real website link from the live Android app, never https://localhost', () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://wfrlkifdlgmlbffumglt.supabase.co');
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  expect(getShareUrl('plan-id')).toBe('https://theunsaved.app/e/plan-id');
});

it('the link sent again says the date and that it can go in a calendar (30 Dec 2026)', () => {
  const plan = { title: 'Dinner', date: '2027-01-09', location: 'Town Hall steps' } as Plan;
  expect(buildResendMessage(plan, 'date', '18:30')).toBe('Dinner: we have a date 📅\nSat 9 Jan · 6:30 PM\nMeet at Town Hall steps\nAdd it to your calendar here 👇');
  expect(buildResendMessage({ ...plan, location: null } as Plan, 'change')).toBe('Dinner: the plan changed 📅\nSat 9 Jan\nAdd it to your calendar here 👇');
});
