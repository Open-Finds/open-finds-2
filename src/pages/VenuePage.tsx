import { useEffect, useRef, useState } from 'react';
import { PageTitle } from '../components/PageTitle';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Loader2, MapPinOff } from 'lucide-react';
import { fetchMySaveOf, fetchPublicVenue, fetchSavedVenue, fetchSavedVenues, type PublicVenue, type SavedVenue } from '../lib/supabase';
import { asVenue, openedFromSuggestion } from '../lib/alsoLike';
import { navigate } from '../lib/router';
import { readPublicVenue } from '../lib/aiSave';
import { placePath, publicVenueLink } from '../lib/publicRecommendation.js';
import { quickShareUrl, UNCHECKED_ADDRESS_NOTICE } from '../lib/venuePage';
import { clearVenueAction, pendingVenueAction, rememberVenueAction, type VenueAction } from '../lib/pendingVenue';
import { VenueDetails } from '../components/VenueDetails';
import { BrandWordmark } from '../components/BrandWordmark';
import { useAuth } from '../context/AuthContext';
import { readCached } from '../lib/cache';
import { dropPage, isMyCopy, keepPage, readPage } from '../lib/keptPages';
import { LoginPage } from './Login';

type KeptVenue = { venue: SavedVenue; owned: boolean };

/** A Quick Share link's venue: only the details that were published. */
const loadRecommended = async (id: string): Promise<PublicVenue | null> => {
  const v = await readPublicVenue(id);
  return v && {
    id, name: v.name, address: v.address, type: v.type as PublicVenue['type'], link: publicVenueLink(v.link),
    lat: null, lon: null, tags: [], photo_url: v.photo_url ?? null, is_mine: false,
  };
};

/**
 * /#/venue/<id> (`quickShare`) is the same page for a Quick Share link.
 * /#/place/<id>: a venue's page from a shared link: the shared venue's own page, or a single save's (older links,
 * and venues Google hasn't confirmed). Anyone can open it.
 * Signed out, Save or Add to plan opens the log-in screen over the page and
 * the action carries on once they're in (rememberVenueAction). Your own
 * venue opens as your full page.
 */
export function VenuePage({ id, quickShare = false, unverified = false, post, signedIn, onClose, onPlan, unreadCount, onNotifications }: {
  id: string; quickShare?: boolean; unverified?: boolean; /** The post a shared link carries. */ post?: string; signedIn: boolean; onClose: () => void;
  onPlan?: (venue: SavedVenue) => void;
  unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth();
  const userId = signedIn ? session?.user.id : undefined;
  // The same venue can come from different links, each with its own post.
  const pageKey = `${quickShare ? 'share:' : ''}${id}${post ? `|${post}` : ''}`;
  // Shown straight away while the fresh copy loads: this page's last copy, or my own save of it. Not when a log-in is
  // carrying on with something, which needs the real venue first.
  const [kept] = useState<KeptVenue | undefined>(() => {
    if (!isMyCopy(userId) || pendingVenueAction()?.id === id) return undefined;
    const mine = quickShare ? undefined : (readCached<SavedVenue[]>('venues') ?? []).find((v) => v.id === id || v.venue_id === id);
    return mine ? { venue: mine, owned: true } : readPage<KeptVenue>('venue', pageKey, userId);
  });
  const [state, setState] = useState<'loading' | 'missing' | 'error' | 'ready'>(kept ? 'ready' : 'loading');
  const [venue, setVenue] = useState<SavedVenue | null>(kept?.venue ?? null);
  const [owned, setOwned] = useState(kept?.owned ?? false);
  /** Changed here while the fresh copy was still on its way, which would be the older one. */
  const changed = useRef(false);
  const [login, setLogin] = useState<VenueAction | null | false>(false);
  const [autoSave, setAutoSave] = useState(false);
  const [retry, setRetry] = useState(0);
  const [mySaves, setMySaves] = useState<SavedVenue[]>([]);

  useEffect(() => {
    let live = true;
    (async () => {
      const pub = await (quickShare ? loadRecommended(id) : fetchPublicVenue(id));
      if (!pub) { dropPage('venue', pageKey); return live && setState('missing'); }
      // A shared venue I have already saved opens as mine. If that can't be checked, it opens as anyone's.
      const mine = !signedIn || quickShare ? null
        : pub.is_mine ? await fetchSavedVenue(id) : await fetchMySaveOf(id).catch(() => null);
      if (!live) return;
      // A Quick Share copy's id is its own, not a shared venue's.
      const open = mine ?? { ...asVenue(pub), link: pub.link ?? post ?? null, ...(quickShare ? { venue_id: null } : {}) };
      if (!changed.current) { setVenue(open); setOwned(!!mine); keepPage<KeptVenue>('venue', pageKey, userId, { venue: open, owned: !!mine }); }
      setState('ready');
      // Carry on with what they were doing before logging in.
      const pending = signedIn ? pendingVenueAction() : null;
      if (pending?.id === id) {
        clearVenueAction();
        if (pending.action === 'save' && !mine) setAutoSave(true);
        if (pending.action === 'plan' && onPlan) onPlan(open);
      }
    })().catch(() => { if (live && !kept) setState('error'); });
    return () => { live = false; };
    // onPlan is the app's own callback; re-running for it would re-plan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, quickShare, post, signedIn, retry]);
  const saved = (next: SavedVenue) => { changed.current = true; setVenue(next); keepPage<KeptVenue>('venue', pageKey, userId, { venue: next, owned }); };

  // For "You might also like", next to what everyone else has saved.
  useEffect(() => {
    if (!signedIn) { setMySaves([]); return; }
    let live = true;
    fetchSavedVenues().then((rows) => { if (live) setMySaves(rows as SavedVenue[]); }).catch(() => undefined);
    return () => { live = false; };
  }, [signedIn]);

  const openSuggestion = (v: SavedVenue) => { openedFromSuggestion.add(v.id); navigate(`/place/${v.id}`); };
  const close = () => (openedFromSuggestion.delete(id) ? window.history.back() : onClose());

  const askLogin = (action: VenueAction | null) => {
    rememberVenueAction(id, action, quickShare ? `/venue/${id}${unverified ? '?u=1' : ''}` : post ? placePath(id, post) : undefined);
    setLogin(action);
  };
  // Changed their mind: a later, unrelated log-in shouldn't bring them back here.
  const cancelLogin = () => { clearVenueAction(); setLogin(false); };

  if (state !== 'ready' || !venue) {
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <BrandWordmark className="block w-44" />
        {state === 'loading' ? <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 size={18} className="animate-spin" />Opening venue…</p>
          : <>
            <MapPinOff size={36} aria-hidden className="text-muted-foreground" />
            <PageTitle>{state === 'missing' ? 'This venue isn’t available' : 'Could not open this venue'}</PageTitle>
            <p className="max-w-sm text-small text-muted-foreground">{state === 'missing' ? 'It may have been removed by the person who shared it.' : 'Check your connection and try again.'}</p>
            {state === 'error' && <button type="button" className="btn-outline" onClick={() => { setState('loading'); setRetry((n) => n + 1); }}>Try again</button>}
            <button type="button" className="btn-primary" onClick={onClose}>Go to The Unsaved</button>
          </>}
      </main>
    );
  }

  return (
    <>
      <VenueDetails key={`${venue.id}-${signedIn}`} venue={venue} owned={owned} asPage signedIn={signedIn} autoSave={autoSave}
        related={mySaves} onOpenVenue={openSuggestion}
        onClose={close} onPlan={() => onPlan?.(venue)} onSaved={saved}
        shareUrl={quickShare ? quickShareUrl(id, unverified) : undefined}
        notice={quickShare && unverified ? UNCHECKED_ADDRESS_NOTICE : undefined} checkAddress={!quickShare}
        onLoginRequired={askLogin} unreadCount={unreadCount} onNotifications={onNotifications} />
      {login !== false && !signedIn && (
        <DialogPrimitive.Root open onOpenChange={(open) => !open && cancelLogin()}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-scrim/60" />
            <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-0 z-[60] overflow-y-auto bg-background">
              <DialogPrimitive.Title className="mx-auto max-w-md px-5 pt-6 text-center text-body font-semibold">
                {login === 'save' ? `Sign in to save ${venue.name}` : login === 'plan' ? `Sign in to plan a night at ${venue.name}` : 'Sign in to The Unsaved'}
              </DialogPrimitive.Title>
              <LoginPage onBack={cancelLogin} />
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}
    </>
  );
}
