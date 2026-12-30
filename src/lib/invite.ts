import type { Plan } from './supabase';
import { Capacitor } from '@capacitor/core';
import { nativeShare } from './nativeShare';
import { recommendationOrigin, stagingSupabase } from './publicRecommendation.js';
import { formatTime } from './time';
import { NO_DATE_LABEL, isUndecided } from './noDate';

/**
 * The warm invite (founder, 8 Dec), without the link:
 *   Out with Pho Vien — you in? 🙌
 *   Sat 13 Dec · 6:00 PM
 *   Robert is hosting. RSVP here 👇
 * It goes as its own message, then the link on its own so the chat app shows
 * the event's photo as a preview card (see useTwoStepShare). `time` is the
 * first stop's start. The clipboard fallback appends the link, because a
 * copied message with no link is useless.
 */
export function buildInviteMessage(plan: Plan, opts: { includeUrl?: boolean; time?: string | null } = {}): string {
  const date = isUndecided(plan) ? NO_DATE_LABEL : new Date(`${plan.date}T00:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');
  const when = opts.time ? `${date} · ${formatTime(opts.time)}` : date;
  const host = plan.host_name?.trim();
  const body = [`${plan.title} — you in? 🙌`, when, host ? `${host} is hosting. RSVP here 👇` : 'RSVP here 👇'].join('\n');
  const url = opts.includeUrl ? getShareUrl(plan.id) : '';
  return url ? [body, url].join('\n') : body;
}

/** The link again, once there is a date or something changed: what is new, and that it can go in a calendar (founder, 30 Dec 2026). */
export function buildResendMessage(plan: Plan, why: 'date' | 'change', time?: string | null): string {
  const date = new Date(`${plan.date}T00:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');
  const meet = plan.location?.trim();
  return [`${plan.title}: ${why === 'date' ? 'we have a date' : 'the plan changed'} 📅`, time ? `${date} · ${formatTime(time)}` : date, ...(meet ? [`Meet at ${meet}`] : []), 'Add it to your calendar here 👇'].join('\n');
}

/** The app's real address, which links people are sent should always use. */
export const APP_URL = 'https://theunsaved.app';

/**
 * Start of a link to send someone: the real domain when the app was opened
 * on an old or Vercel address (open-finds-2.vercel.app), else wherever it's
 * running (so local testing still links to itself).
 */
export function appBase(): string {
  if (import.meta.env.VITE_SUPABASE_URL === stagingSupabase) {
    const origin = recommendationOrigin(true, import.meta.env.VITE_RECOMMENDATION_ORIGIN, import.meta.env.VITE_STAGING_RECOMMENDATION_ORIGIN);
    return origin ? origin + '/' : '';
  }
  // The Android app runs on https://localhost, which is useless to anyone it's sent to.
  if (Capacitor.getPlatform() === 'android') return `${APP_URL}/`;
  const { hostname, origin, pathname } = window.location;
  return hostname.endsWith('.vercel.app') ? `${APP_URL}/` : `${origin}${pathname}`;
}

/**
 * An event's link. On the real site (and the staging test site) it's the short
 * /e/<id> address, whose small page gives chat apps the event's photo and name
 * as a preview, then opens the event. Anywhere else (local testing) the page
 * isn't there, so it's the app's own address.
 */
export function getShareUrl(planId: string): string {
  const base = appBase();
  if (!base) return '';
  return /^https:\/\/[^/]+\/$/.test(base) && !/^https:\/\/localhost\//.test(base) ? base + 'e/' + planId : base + '#/plan/' + planId + '/rsvp';
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function shareOrCopy(title: string, text: string, url: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (!url) throw new Error('Public sharing is unavailable.');
  const full = text.includes(url) ? text : [text.trim(), url].filter(Boolean).join('\n');
  if (Capacitor.getPlatform() === 'android') {
    try {
      await nativeShare.send({ text: full });
      return 'shared';
    } catch {
      // The WebView clipboard is still useful if the native chooser cannot open.
    }
  } else if (navigator.share) {
    try {
      await navigator.share({ title, ...(text.trim() ? { text } : {}), url });
      return 'shared';
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError') return 'cancelled';
    }
  }
  if (!await copyToClipboard(full)) throw new Error('Could not open sharing or copy the link.');
  return 'copied';
}

/**
 * Shares words on their own, with no link. Used when a message is sent as its own bubble ahead of a link,
 * the way a shared reel and a typed message arrive separately.
 */
export async function shareTextOnly(title: string, text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  const words = text.trim();
  if (!words) throw new Error('There is no message to send.');
  if (Capacitor.getPlatform() === 'android') {
    try {
      await nativeShare.send({ text: words });
      return 'shared';
    } catch {
      // Fall back to the clipboard below.
    }
  } else if (navigator.share) {
    try {
      await navigator.share({ title, text: words });
      return 'shared';
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError') return 'cancelled';
    }
  }
  if (!await copyToClipboard(words)) throw new Error('Could not open sharing or copy the message.');
  return 'copied';
}
