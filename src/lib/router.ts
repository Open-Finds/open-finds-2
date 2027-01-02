import { useEffect, useState, useCallback } from 'react';
import { postFromParam } from './publicRecommendation.js';
import type { LegalId } from './legal';

export type Route =
  | { name: 'home' }
  | { name: 'events' | 'friends' | 'settings' | 'planner' | 'discover' }
  | { name: 'create' }
  | { name: 'build' }
  | { name: 'saved' }
  | { name: 'venues' }
  | { name: 'venue-page'; id: string; quickShare?: boolean; unverified?: boolean; /** The post a shared /place/ link came from. */ post?: string }
  | { name: 'add-friend'; username: string }
  | { name: 'my-venues' }
  | { name: 'plan'; id: string }
  | { name: 'share'; id: string }
  | { name: 'rsvp'; id: string }
  | { name: 'confirmed'; id: string }
  | { name: 'declined'; id: string }
  | { name: 'dashboard'; id: string }
  | { name: 'trip'; id: string }
  | { name: 'trip-rsvp'; id: string }
  | { name: 'trip-setup' }
  | { name: 'trip-day'; tripId: string; dayId: string }
  | { name: 'venue-portal' }
  | { name: 'venue-dashboard' }
  | { name: 'subscription' }
  | { name: 'legal'; id: LegalId }
  | { name: 'admin'; tab?: string };

function parseHash(): Route {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  // Strip query string before splitting so ?rsvp=xxx doesn't corrupt segment matching
  const pathOnly = hash.split('?')[0];
  const parts = pathOnly.split('/').filter(Boolean);

  if (parts.length === 0) return { name: 'home' };
  if (parts[0] === 'events' || parts[0] === 'friends' || parts[0] === 'settings' || parts[0] === 'planner' || parts[0] === 'discover') return { name: parts[0] };
  if (parts[0] === 'create') {
    if (parts[1] === 'build') return { name: 'build' };
    return { name: 'create' };
  }
  if (parts[0] === 'saved') return { name: 'saved' };
  if (parts[0] === 'venues') return { name: 'venues' };
  // A Quick Share link (a venue recommendation): the same venue page.
  if (parts[0] === 'venue' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(parts[1] ?? '')) {
    return { name: 'venue-page', id: parts[1], quickShare: true, unverified: /(^|&)u=1(&|$)/.test(hash.split('?')[1] ?? '') };
  }
  // A saved venue's own page, open to anyone with the link.
  if (parts[0] === 'place' && parts[1]) {
    const post = postFromParam(new URLSearchParams(hash.split('?')[1] ?? '').get('post'));
    return { name: 'venue-page', id: parts[1], ...(post ? { post } : {}) };
  }
  // A friend's link: who it is from.
  if (parts[0] === 'u' && /^\w{1,30}$/.test(parts[1] ?? '')) return { name: 'add-friend', username: parts[1] };
  if (parts[0] === 'my-venues') return { name: 'my-venues' };
  if (parts[0] === 'plan' && parts[1]) {
    const id = parts[1];
    if (parts[2] === 'share') return { name: 'share', id };
    if (parts[2] === 'rsvp') return { name: 'rsvp', id };
    if (parts[2] === 'confirmed') return { name: 'confirmed', id };
    if (parts[2] === 'declined') return { name: 'declined', id };
    if (parts[2] === 'dashboard') return { name: 'dashboard', id };
    // Bare /plan/[id] — treat as the guest RSVP view so share links work
    return { name: 'rsvp', id };
  }
  if (parts[0] === 'trip' && parts[1]) {
    const id = parts[1];
    if (parts[2] === 'rsvp') return { name: 'trip-rsvp', id };
    if (parts[2] === 'day' && parts[3]) return { name: 'trip-day', tripId: id, dayId: parts[3] };
    return { name: 'trip', id };
  }
  if (parts[0] === 'trip-setup') return { name: 'trip-setup' };
  if (parts[0] === 'venue-portal') return { name: 'venue-portal' };
  if (parts[0] === 'venue-dashboard') return { name: 'venue-dashboard' };
  if (parts[0] === 'subscription') return { name: 'subscription' };
  if (parts[0] === 'privacy' || parts[0] === 'terms' || parts[0] === 'delete-account') return { name: 'legal', id: parts[0] };
  if (parts[0] === 'admin') return parts[1] ? { name: 'admin', tab: parts[1] } : { name: 'admin' };
  return { name: 'home' };
}

export function useRouter() {
  const [route, setRoute] = useState<Route>(() => parseHash());

  useEffect(() => {
    const onChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((path: string) => {
    const clean = path.startsWith('#') ? path : `#${path}`;
    window.location.hash = clean;
    window.scrollTo(0, 0);
  }, []);

  return { route, navigate };
}

export function navigate(path: string) {
  const clean = path.startsWith('#') ? path : `#${path}`;
  window.location.hash = clean;
  window.scrollTo(0, 0);
}
