import { Capacitor } from '@capacitor/core';

/**
 * "Open in app" for event links on Android phones (founder, 20 Dec): Messenger's own browser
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
 * Opens the installed app on the event (the app reads theunsaved://e/<id>). Without the app,
 * Chrome goes to the fallback, this same page, so the visitor stays on the website.
 */
export function appLink(planId: string, fallback: string): string {
  return `intent://e/${planId}#Intent;scheme=theunsaved;package=${LIVE_APP_ID};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

/** "Not now" hides it on this phone; a tap that came back here (no app) hides it for this visit. */
export function shouldOfferApp(): boolean {
  try { return !window.localStorage.getItem(DISMISSED) && !window.sessionStorage.getItem(TRIED); } catch { return true; }
}
export function dismissAppOffer() { try { window.localStorage.setItem(DISMISSED, '1'); } catch { /* private mode */ } }
export function markAppTried() { try { window.sessionStorage.setItem(TRIED, '1'); } catch { /* private mode */ } }

/** The event an app link names (theunsaved://e/<id>), or null. */
export function eventFromAppLink(link: string | undefined | null): string | null {
  const match = /^theunsaved(?:-staging)?:\/\/e\/([^/?#]+)/i.exec(link ?? '');
  return match && UUID.test(match[1]) ? match[1] : null;
}
