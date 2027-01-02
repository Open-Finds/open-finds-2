import { Capacitor } from '@capacitor/core';
import { placePath, postFromParam } from './publicRecommendation.js';

/**
 * "Open in app" for event links on Android phones (founder, 20 Dec), and for venue links (founder, 30 Dec 2026): Messenger's own browser
 * isn't signed in, so the app is the better place for an invite. Only the live app (The Unsaved)
 * is offered, and only on the live website, so a test site never opens live data.
 */
export const LIVE_APP_ID = 'com.example.openfinds2';
const LIVE_HOSTS = ['theunsaved.app', 'www.theunsaved.app'];
const DISMISSED = 'unsaved:open-in-app-dismissed';
const TRIED = 'unsaved:open-in-app-tried';

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

/** An Android phone's browser (Chrome, Messenger, Instagram…) on the live site, not the app itself. */
export function offersApp(userAgent = navigator.userAgent, hostname = window.location.hostname): boolean {
  return /Android/i.test(userAgent) && !Capacitor.isNativePlatform() && LIVE_HOSTS.includes(hostname);
}

/**
 * Opens the installed app on the event or venue (`target`: e/<id>, place/<id>?post=… or venue/<id>; the app reads theunsaved://<target>). Without the app,
 * Chrome goes to the fallback, this same page, so the visitor stays on the website.
 */
export function appLink(target: string, fallback: string): string {
  return `intent://${target}#Intent;scheme=theunsaved;package=${LIVE_APP_ID};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

/** "Not now" hides it on this phone; a tap that came back here (no app) hides it for this visit. */
export function shouldOfferApp(): boolean {
  try { return !window.localStorage.getItem(DISMISSED) && !window.sessionStorage.getItem(TRIED); } catch { return true; }
}
export function dismissAppOffer() { try { window.localStorage.setItem(DISMISSED, '1'); } catch { /* private mode */ } }
export function markAppTried() { try { window.sessionStorage.setItem(TRIED, '1'); } catch { /* private mode */ } }

/** The page an app link asks for (theunsaved://e/<id>, place/<id>, venue/<id>), or null. */
export function pageFromAppLink(link: string | undefined | null): string | null {
  const match = /^theunsaved(?:-staging)?:\/\/(e|place|venue)\/([^/?#]+)(?:\?([^#]*))?/i.exec(link ?? '');
  if (!match || !UUID.test(match[2])) return null;
  const [, kind, id, query] = match, asked = new URLSearchParams(query ?? '');
  if (kind.toLowerCase() === 'e') return `/plan/${id}`;
  return kind.toLowerCase() === 'place' ? placePath(id, postFromParam(asked.get('post'))) : `/venue/${id}${asked.get('u') === '1' ? '?u=1' : ''}`;
}
