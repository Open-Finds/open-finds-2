import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AddressCheck } from './AddressCheck';
import { AlsoLike } from './AlsoLike';
import { brandTokens, otherBranches, switchableBranches } from '../lib/venueBranches';
import { asVenue } from '../lib/alsoLike';
import { FriendsRatings } from './FriendsRatings';
import { LikeButton } from './LikeButton';
import { PlaceReviews } from './PlaceReviews';
import { fetchPlaceSocial, type PlaceSocial } from '../lib/placeSocial';
import { PlanIcon } from './PlanIcon';
import { useUndoNote } from '../lib/undoNote';
import { useActivitySharing } from '../lib/activitySharing';
import { addressUnchecked } from '../lib/venuePage';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  AlertTriangle, ArrowLeftRight, Bookmark, Check, LogIn, ChevronLeft, ExternalLink, MapPin, Navigation, Share2, Star, Tag,
} from 'lucide-react';
import { fetchVenueBranches, updateSavedVenue, type Collection, type SavedVenue } from '../lib/supabase';
import { RemoveVenueDialog } from './ConfirmDialog';
import { SavedVenueCard } from './SavedVenueCard';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { linkHref } from '../lib/links';
import { mapsVenueDirectionsUrl, mapsVenueUrl } from '../lib/maps';
import { googlePlaceId } from '../lib/placeLinks';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { CATEGORY_SHORT, categoryOf, shownTags, tagLabel } from '../lib/taxonomy';
import { shareOrCopy } from '../lib/invite';
import { BrandWordmark } from './BrandWordmark';
import { NotificationBell } from './NotificationBell';
import { VenueMenu } from './VenuePhotoCard';
import { VenueThumb } from './VenueThumb';
import { PhotoCredit, fromGoogle } from './PhotoCredit';
import { SaveVenueSheet } from './SaveVenueSheet';
import { VisitedWindow } from './VisitedWindow';
import { DrawnTick } from './DrawnTick';
import { AddToPlanDialog } from './AddToPlanDialog';
import { MdVenueShare } from './MdVenueShare';
import { useAuth } from '../context/AuthContext';
import { isOn, useMdSettings } from '../lib/mdSettings';
import type { VenueAction } from '../lib/pendingVenue';
import { sourceOf, suburbOf, venueShareUrl } from '../lib/venuePage';
import { displayAddress } from '../lib/publicRecommendation.js';
import { ignoreMenu } from '../lib/menuTouch';

const pill = 'inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-3 text-body font-bold transition-[background-color,transform] duration-150 active:scale-[0.98] disabled:opacity-50 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
const panel = 'rounded-[19px] border border-border/70 bg-card shadow-1 dark:border-border dark:shadow-none';

/**
 * A venue's own page: photo, what it is and where, the two main actions
 * (save state and Add to plan), directions, likes, what people who went say
 * (founder, 27 Dec 2026, where the map was), the post it was saved from, and similar places nearby. Full screen over the current view;
 * Back (or Escape) returns to it.
 *
 * Someone else's venue (a shared collection, or a link) offers Save instead
 * of Mark visited. Signed out, Save and Add to plan ask to log in first.
 */

export function VenueDetails({
  venue, onClose, onPlan, onSaved, owned, related = [], onOpenVenue, unreadCount, onNotifications,
  signedIn = true, asPage = false, onLoginRequired, autoSave = false, onCopied,
  collections, venueCollectionIds, onToggleCollection, onDeleted, shareUrl, shareLink, saveVenue, photoCredit, notice, checkAddress = false, friendsSaid, onSocial,
}: {
  venue: SavedVenue; onClose: () => void; onPlan: () => void;
  onSaved: (v: SavedVenue) => void; owned: boolean;
  /** What Share sends, when it isn't this saved venue's own page. */
  shareUrl?: string;
  /** The same, when the link has to be made first. */
  shareLink?: () => Promise<string>;
  /** How Save saves it, when it isn't a copy of what is shown. */
  saveVenue?: () => Promise<{ venue: SavedVenue; existed: boolean }>;
  /** Who took the photo, when Google asks for their name beside it. */
  photoCredit?: { name: string; uri: string | null } | null;
  /** A warning about this venue, shown under its name. */
  notice?: string;
  /** A saved venue's page: ask "Is this address correct?" when Google has not confirmed it (AddressCheck). */
  checkAddress?: boolean;
  /** Discover: what friends who went said about it, with their photos. */
  friendsSaid?: ReactNode;
  /** A like or a review changed here, for the page behind. */
  onSocial?: (change: Partial<Pick<PlaceSocial, 'liked' | 'likes' | 'reviews' | 'stars'>>) => void;
  /** Edit pop-up: the collection chips, when the caller has them. */
  collections?: Collection[];
  venueCollectionIds?: string[];
  onToggleCollection?: (collectionId: string) => void;
  /** Edit pop-up: Remove venue, when the caller can drop it from its list. */
  onDeleted?: (id: string) => void;
  /** The person's other saved venues, for "You might also like". */
  related?: SavedVenue[];
  onOpenVenue?: (v: SavedVenue) => void;
  unreadCount?: number;
  onNotifications?: () => void;
  /** Opened at its own address: the phone's Back goes to the page before it. */
  asPage?: boolean;
  /** Signed out: Save and Add to plan call onLoginRequired instead. */
  signedIn?: boolean;
  onLoginRequired?: (action: VenueAction | null) => void;
  /** Open the Save sheet straight away (carrying on after logging in). */
  autoSave?: boolean;
  /** Someone else's venue was saved to my venues. */
  onCopied?: (saved: SavedVenue) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [saveOpen, setSaveOpen] = useState(autoSave && signedIn && !owned);
  const [copied, setCopied] = useState<{ venue: SavedVenue; existed: boolean } | null>(null);
  const [error, setError] = useState('');
  const [shared, setShared] = useState(false);
  // MD's Settings, tracker 31: Share offers your layouts too. Only when signed in: the settings are the account's.
  const { session } = useAuth();
  const { settings: md } = useMdSettings(signedIn ? session?.user.id : undefined);
  const layoutShare = !!session && signedIn && isOn(md, 'venueLayouts');
  const [choosingShare, setChoosingShare] = useState(false);
  const [showDock, setShowDock] = useState(false);
  const [editing, setEditing] = useState(false);
  // Remove asks in the same window as everywhere else (founder, 14 Dec).
  const [removing, setRemoving] = useState(false);
  const [rating, setRating] = useState(false);
  const [rateError, setRateError] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const { sharing } = useActivitySharing();
  const category = categoryOf(venue);
  const CategoryIcon = CATEGORY_ICONS[category];
  const source = linkHref(venue.link);
  const origin = source ? sourceOf(source) : null;
  const area = suburbOf(venue.address);
  // Other saved branches of this chain, nearest first (founder, 21 Dec 2026). Your own saves only, for now.
  const branches = useMemo(() => otherBranches(venue, related), [venue, related]);
  // "Switch branch" (founder, 22 Dec 2026): any branch people have saved, opened as its own page.
  const [publicBranches, setPublicBranches] = useState<SavedVenue[]>([]);
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    setPublicBranches([]); setSwitching(false);
    if (!onOpenVenue || venue.id.startsWith('quickfind:')) return;
    let live = true;
    fetchVenueBranches(venue.id, brandTokens(venue))
      .then((rows) => { if (live) setPublicBranches(rows.map(asVenue)); })
      .catch(() => undefined);
    return () => { live = false; };
    // Only a new venue needs a new search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue.id, venue.name, venue.address]);
  const switchable = useMemo(() => switchableBranches(venue, related, publicBranches), [venue, related, publicBranches]);
  const tags = shownTags(venue);

  // Likes and reviews are on the shared venue, so only a place Google confirmed has them. A Quick Share copy has an id of its own.
  const [social, setSocial] = useState<PlaceSocial | null>(null), sharedId = venue.venue_id === undefined || venue.venue_id ? venue.venue_id ?? venue.id : null;
  useEffect(() => {
    setSocial(null);
    if (!sharedId) return;
    let live = true;
    fetchPlaceSocial(sharedId).then((now) => { if (live) setSocial(now); }, () => {});
    return () => { live = false; };
  }, [sharedId]);
  // Google's id for this very place, so Maps never opens another branch or just the street address.
  const [onGoogle, setOnGoogle] = useState<{ of: string; id: string | null } | null>(null);
  useEffect(() => {
    if (!sharedId || venue.id.startsWith('quickfind:')) return;
    let live = true;
    void googlePlaceId(sharedId).then((id) => { if (live) setOnGoogle({ of: sharedId, id }); });
    return () => { live = false; };
  }, [sharedId, venue.id]);
  const googleId = onGoogle && onGoogle.of === sharedId ? onGoogle.id : null;
  const directions = mapsVenueDirectionsUrl(venue, googleId);
  const note = useUndoNote();
  const socialChanged = (to: Partial<PlaceSocial>) => { setSocial((now) => now && { ...now, ...to }); onSocial?.(to); };

  // Back from a suggestion returns to the venue it was opened from. (Opened as a page, the address does that.)
  const trail = useRef<SavedVenue[]>([]);
  const openSuggestion = (v: SavedVenue) => {
    if (!asPage && !venue.id.startsWith('quickfind:')) trail.current.push(venue);
    onOpenVenue?.(v);
  };
  const goBack = () => {
    const last = trail.current.pop();
    if (last) onOpenVenue?.(related.find((v) => v.id === last.id) ?? last); else onClose();
  };

  // Back to the top when moving to another venue from "You might also like".
  useEffect(() => { scroller.current?.scrollTo?.({ top: 0 }); setError(''); setRateError(false); setShared(false); setCopied(null); setEditing(false); setAsking(false); }, [venue.id]);
  // A new plan, or one you already have (founder, 17 Dec).
  const [planning, setPlanning] = useState(false);
  const plan = () => (signedIn ? setPlanning(true) : onLoginRequired?.('plan'));
  const startSave = () => (signedIn ? setSaveOpen(true) : onLoginRequired?.('save'));

  // The bottom bar repeats the main actions once they have scrolled away.
  const onScroll = () => {
    const root = scroller.current, target = actions.current;
    if (root && target) setShowDock(target.getBoundingClientRect().bottom < root.getBoundingClientRect().top);
  };

  // The link shown in MD's share window, worked out as it opens: the shared page for a confirmed venue.
  const [sharePage, setSharePage] = useState('');
  const share = async () => {
    setError('');
    try {
      if (layoutShare && !choosingShare) { setSharePage(shareUrl ?? await venueShareUrl(venue)); setChoosingShare(true); return; }
      // Android opens its own share sheet; elsewhere the browser's, or the link is copied.
      // The link alone, so chat apps show just the preview card.
      if (await shareOrCopy(venue.name, '', shareUrl ?? await (shareLink ? shareLink() : venueShareUrl(venue))) === 'copied') setShared(true);
    } catch { setError('Could not share this venue. Try again.'); }
  };
  const linkShare = async () => {
    setError('');
    try { if (await shareOrCopy(venue.name, '', shareUrl ?? await venueShareUrl(venue)) === 'copied') setShared(true); }
    catch { setError('Could not share this venue. Try again.'); }
  };
  const saveRating = async (updates: { rating?: number | null; rating_shared: boolean }) => {
    setRating(true); setRateError(false);
    try { onSaved(await updateSavedVenue(venue.id, updates)); }
    catch { setRateError(true); }
    finally { setRating(false); }
  };
  // Tapping the current rating again clears it. Friends see every rating given from here.
  const rate = (value: number) => {
    const cleared = venue.rating === value;
    return saveRating({ rating: cleared ? null : value, rating_shared: !cleared });
  };
  const [visitedNow, setVisitedNow] = useState<boolean | null>(null), visited = visitedNow ?? venue.visited;
  /** Been there a moment ago: how was it? */
  const [asking, setAsking] = useState(false), [reviewed, setReviewed] = useState(0);
  const toggleVisited = async () => {
    if (busy) return;
    // Shown at once; it goes back if it could not be saved.
    const to = !venue.visited;
    setBusy(true); setError(''); setVisitedNow(to);
    try { onSaved(await updateSavedVenue(venue.id, { visited: to })); if (to) setAsking(true); }
    catch { setError('Visited status could not be saved. Please try again.'); }
    finally { setBusy(false); setVisitedNow(null); }
  };

  const mainActions = (dock = false) => (
    <div className="grid grid-cols-2 gap-3">
      {!owned && (
        <button type="button" className={`${pill} ${copied ? 'bg-card text-foreground ring-2 ring-inset ring-primary' : 'bg-primary-gradient text-primary-foreground hover:bg-primary-gradient-hover'}`}
          disabled={!!copied} aria-pressed={copied ? true : undefined} onClick={startSave} tabIndex={dock && !showDock ? -1 : undefined}>
          {copied ? <DrawnTick size={22} /> : <Bookmark size={22} strokeWidth={2.2} />}{copied ? 'Saved' : 'Save'}
        </button>
      )}
      {owned && (
        <button type="button" className={`${pill} ${visited ? 'bg-card text-foreground ring-2 ring-inset ring-primary' : 'bg-primary-gradient text-primary-foreground hover:bg-primary-gradient-hover'}`}
          aria-pressed={visited} onClick={toggleVisited} tabIndex={dock && !showDock ? -1 : undefined}>
          <Check size={22} strokeWidth={2.4} />{visited ? 'Visited' : 'Mark visited'}
        </button>
      )}
      <button type="button" className={`${pill} bg-ai-soft text-ai-soft-foreground hover:bg-ai-soft/80`} onClick={plan} tabIndex={dock && !showDock ? -1 : undefined}>
        <PlanIcon size={22} strokeWidth={2.2} />Plan it
      </button>
    </div>
  );

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && goBack()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content aria-describedby={undefined} data-back={asPage ? 'page' : undefined}
          onOpenAutoFocus={(e) => { e.preventDefault(); scroller.current?.focus(); }}
          onInteractOutside={ignoreMenu}
          className="beside-menu fixed inset-0 z-50 bg-background text-foreground data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-8 motion-reduce:animate-none">
          <div ref={scroller} tabIndex={-1} onScroll={onScroll} className="h-full overflow-y-auto overscroll-contain outline-none">
            <div className="venue-room mx-auto w-full max-w-2xl px-4 pb-32 sm:px-6">
              {/* It stays at the top (founder, 26 Dec 2026). The bell sits in the corner, level with this row; the row leaves it room. */}
              <header className={`sticky top-0 z-20 -mx-4 flex min-h-16 items-center gap-2 bg-background px-4 pb-1 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] sm:-mx-6 sm:px-6 ${onNotifications ? 'pr-14' : ''}`}>
                <DialogPrimitive.Close className="page-round" aria-label="Back">
                  <ChevronLeft size={24} />
                </DialogPrimitive.Close>
                <BrandWordmark className="block w-[88px] min-w-0" />
                <span className="flex-1" />
                {!signedIn && <button type="button" onClick={() => onLoginRequired?.(null)} className="btn-outline btn-sm shrink-0 rounded-full"><LogIn size={16} />Log in</button>}
                {onNotifications && <NotificationBell unreadCount={unreadCount} onClick={onNotifications} />}
              </header>

              <div className="relative mt-3 grid aspect-[16/10] place-items-center overflow-hidden rounded-[22px] bg-muted">
                <CategoryIcon size={64} strokeWidth={1.5} className="text-info" aria-hidden />
                <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at}
                  canFetch={owned} className="absolute inset-0 size-full rounded-none" />
              </div>
              {(photoCredit || venue.id.startsWith('quickfind:') || fromGoogle(venue.photo_url)) && <PhotoCredit credit={photoCredit ?? null} className="mt-1 px-1" />}

              <DialogPrimitive.Title className="page-title mt-5 text-[clamp(28px,8vw,40px)] leading-[1.2]">
                {venue.name}
              </DialogPrimitive.Title>
              {/* The dots keep their place at the end of the line: a long suburb wraps beside them, never under. */}
              <div className="mt-2 flex items-start gap-2">
                <p className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-body font-semibold">
                  <span className="inline-flex min-w-0 items-center gap-1.5"><MapPin size={19} className="shrink-0 text-info" aria-hidden /><span>{area}<span aria-hidden>{' ·'}</span></span></span>
                  <span className="inline-flex items-center gap-1.5"><CategoryIcon size={19} className="shrink-0 text-info" aria-hidden />{CATEGORY_SHORT[category]}</span>
                </p>
                {owned && <VenueMenu venue={venue} onEdit={() => setEditing(true)} onRemove={onDeleted ? () => setRemoving(true) : undefined} className="-mr-3 hover:bg-muted" />}
              </div>
              <p className="text-small text-muted-foreground">{displayAddress(venue.name, venue.address)}</p>
              {onOpenVenue && switchable.length > 0 && (
                <button type="button" onClick={() => setSwitching(true)}
                  className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-full px-1 text-small font-semibold text-info hover:underline">
                  <ArrowLeftRight size={17} aria-hidden />Switch branch ({switchable.length})
                </button>
              )}
              {!notice && checkAddress && addressUnchecked(venue) && <AddressCheck key={`${venue.id}-${venue.address}`} venueId={venue.id} owned={owned} signedIn={signedIn} onLoginRequired={() => onLoginRequired?.(null)} />}
              {notice && <p className="mt-3 flex items-start gap-2 rounded-md bg-warning-soft px-4 py-3 text-small"><AlertTriangle size={18} aria-hidden className="shrink-0" />{notice}</p>}
              {owned && venue.personal_note && <p className="mt-3 text-body text-muted-foreground">{venue.personal_note}</p>}
              {tags.length > 0 && <ul className="mt-3 flex flex-wrap gap-2" aria-label="Tags">{tags.map((t) => (
                <li key={t} className="inline-flex items-center gap-1 rounded-full bg-ai-soft px-3 py-1 text-small text-ai-soft-foreground"><Tag size={13} aria-hidden />{tagLabel(t)}</li>
              ))}</ul>}

              <div ref={actions} className="mt-6">{mainActions()}</div>
              {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
              {copied && <p role="status" className="mt-3 rounded-md bg-success-soft px-4 py-3 text-small">{copied.existed ? 'Already in your venues' : 'Saved to your venues'}.</p>}

              <div className={`mt-2 grid items-center ${social ? 'grid-cols-[minmax(0,1.25fr)_1px_minmax(0,1fr)_1px_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)]'}`}>
                {directions
                  ? <a href={directions} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md font-semibold hover:bg-muted"><Navigation size={19} aria-hidden />Directions</a>
                  : <span />}
                <span aria-hidden className="h-7 bg-border" />
                {social && <><LikeButton placeId={social.place_id} name={venue.name} value={social} onChange={socialChanged} onProblem={setError} onLogin={signedIn ? undefined : () => onLoginRequired?.(null)}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md font-semibold hover:bg-muted" /><span aria-hidden className="h-7 bg-border" /></>}
                <button type="button" onClick={share} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md font-semibold hover:bg-muted"><Share2 size={19} aria-hidden />{shared ? 'Copied' : 'Share'}</button>
              </div>

              {/* Google's own page of the place: what Directions never showed (founder, 30 Dec 2026). */}
              <a href={mapsVenueUrl(venue, googleId)} target="_blank" rel="noopener noreferrer" className={`${panel} mt-3 flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>
                <span className="min-w-0 flex-1"><span className="block text-label">See it on <span translate="no">Google Maps</span></span>
                  <span className="block text-small text-muted-foreground">Reviews, more photos and opening hours</span></span>
                <ExternalLink size={19} className="shrink-0 text-info" aria-hidden />
              </a>

              {friendsSaid}

              {owned && (
                <section aria-labelledby="your-rating" className={`${panel} mt-4 p-4`}>
                  <h2 id="your-rating" className="text-heading font-bold">Your rating</h2>
                  {venue.rating && !venue.rating_shared
                    ? <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-small text-muted-foreground">Only you can see this.</p>
                      <button type="button" disabled={rating} onClick={() => saveRating({ rating_shared: true })} className="btn-outline btn-sm">Share with friends</button>
                    </div>
                    : <p className="text-small text-muted-foreground">{sharing === false ? 'Your activity is private, so only you can see this.'
                      : venue.activity_hidden ? 'You hid this place from friends, so only you can see this.'
                      : 'Your friends can see this. Nobody else can.'}</p>}
                  <div role="group" aria-labelledby="your-rating" className="mt-2 flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button key={value} type="button" disabled={rating} onClick={() => rate(value)}
                        aria-label={`${value} out of 5`} aria-pressed={venue.rating === value}
                        className="grid size-11 place-items-center rounded-full text-primary-text transition-transform active:scale-90 disabled:opacity-60 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <Star size={30} aria-hidden fill={venue.rating && value <= venue.rating ? 'currentColor' : 'none'} />
                      </button>
                    ))}
                    <span className="ml-2 text-small tabular-nums text-muted-foreground">{venue.rating ? `${venue.rating}/5` : 'Tap to rate'}</span>
                  </div>
                  {rateError && <p role="alert" className="mt-2 text-small text-destructive-text">Your rating could not be saved. Please try again.</p>}
                  <FriendsRatings venueId={venue.id} owned />
                </section>
              )}
              {!owned && signedIn && <FriendsRatings venueId={venue.id} owned={false} />}

              {/* Its key is not the bare id: AlsoLike's is the same one for a place that isn't mine, and then both are drawn twice. */}
              {social && <PlaceReviews key={`reviews:${social.place_id}:${reviewed}`} placeId={social.place_id} name={venue.name} page onSay={note.say} signedIn={signedIn} onLogin={() => onLoginRequired?.(null)} onChange={(reviews, stars) => socialChanged({ reviews, stars })} />}

              {source && origin && (
                <section aria-labelledby="origin" className={`${panel} mt-4 flex items-center gap-4 p-3`}>
                  <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-3xl" aria-hidden>
                    {venue.photo_url ? <img src={venue.photo_url} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /> : <CategoryIcon size={30} className="text-info" />}
                  </span>
                  <div className="min-w-0">
                    <h2 id="origin" className="text-body font-bold">Originally spotted on {origin.name}</h2>
                    <p className="text-small text-muted-foreground">{origin.video ? 'Check out the original post for more!' : 'See where you found it.'}</p>
                    <a href={source} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-border px-4 text-small font-semibold hover:bg-muted">
                      {origin.video ? 'Watch reel' : 'Open link'}<ExternalLink size={15} aria-hidden />
                    </a>
                  </div>
                </section>
              )}

              {onOpenVenue && branches.length > 0 && (
                <section aria-labelledby="other-branches" className={`${panel} mt-4 p-4`}>
                  <h2 id="other-branches" className="text-subheading text-foreground">Other branches</h2>
                  <p className="text-small text-muted-foreground">You've saved {branches.length === 1 ? 'another branch' : `${branches.length} other branches`} of {venue.name}.</p>
                  <ul className="mt-2 divide-y divide-border">
                    {branches.map((b) => (
                      <li key={b.id}>
                        <button type="button" onClick={() => openSuggestion(b)} className="flex min-h-11 w-full min-w-0 items-center gap-3 py-2 text-left">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-body font-medium text-foreground">{b.name}</span>
                            <span className="block truncate text-small text-muted-foreground">{suburbOf(b.address) || b.address}</span>
                          </span>
                          {b.km != null && <span className="shrink-0 text-small tabular-nums text-muted-foreground">{b.km < 1 ? `${Math.round(b.km * 1000)} m` : `${b.km.toFixed(b.km < 10 ? 1 : 0)} km`}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {onOpenVenue && <AlsoLike key={venue.id} venue={venue} saved={related} onOpen={openSuggestion} />}
            </div>
          </div>

          {/* Keeps scrolled content from showing behind the phone's clock and battery. */}
          <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-10 h-[env(safe-area-inset-top,0px)] bg-background" />
          <Dialog open={switching} onOpenChange={setSwitching}>
            <DialogContent className="sm:max-w-md"><div className="min-w-0">
              <DialogHeader>
                <DialogTitle>Switch branch</DialogTitle>
                <DialogDescription>You're looking at {venue.name}, {displayAddress(venue.name, venue.address)}.</DialogDescription>
              </DialogHeader>
              <ul className="mt-2 divide-y divide-border">
                {switchable.map((b) => (
                  <li key={b.id}>
                    <button type="button" onClick={() => { setSwitching(false); openSuggestion(b); }}
                      className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-left hover:bg-muted">
                      <span className="min-w-0">
                        <span className="block text-body font-medium text-foreground">{b.name}</span>
                        <span className="block text-small text-muted-foreground">{displayAddress(b.name, b.address)}</span>
                      </span>
                      {b.km != null && <span className="shrink-0 text-small tabular-nums text-muted-foreground">{b.km < 1 ? `${Math.round(b.km * 1000)} m` : `${b.km.toFixed(b.km < 10 ? 1 : 0)} km`}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div></DialogContent>
          </Dialog>
          {owned && <Dialog open={editing} onOpenChange={(open) => !open && setEditing(false)}>
            <DialogContent className="sm:max-w-2xl"><div className="min-w-0">
              <DialogHeader><DialogTitle>Edit venue</DialogTitle><DialogDescription>Changes update your saved venues.</DialogDescription></DialogHeader>
              {editing && <SavedVenueCard venue={venue} isEditing onEditStart={() => {}} onEditEnd={() => setEditing(false)} onSaved={onSaved}
                collections={collections} venueCollectionIds={venueCollectionIds} onToggleCollection={onToggleCollection}
                onDeleted={onDeleted && ((id) => { setEditing(false); onDeleted(id); })} />}
            </div></DialogContent>
          </Dialog>}
          {owned && onDeleted && <RemoveVenueDialog venue={removing ? venue : null} onOpenChange={setRemoving} onRemoved={(id) => { setRemoving(false); onDeleted(id); }} />}
          {choosingShare && <MdVenueShare venue={venue} page={sharePage} settings={md}
            onShareLink={() => void linkShare()} onClose={() => setChoosingShare(false)} />}
          {asking && <VisitedWindow name={venue.name} placeId={social?.place_id ?? null} stars={venue.rating} onClose={() => setAsking(false)}
            onStars={(stars) => saveRating({ rating: stars, rating_shared: true })}
            onReviewed={() => { setAsking(false); setReviewed((n) => n + 1); note.say('Thanks, your review is up', undefined, true);
              if (sharedId) void fetchPlaceSocial(sharedId).then((now) => { if (now) { setSocial(now); onSocial?.({ reviews: now.reviews, stars: now.stars }); } }, () => {}); }} />}
          {planning && <AddToPlanDialog venues={[venue]} onClose={() => setPlanning(false)} onNewPlan={() => { setPlanning(false); onPlan(); }} onViewPlan={onClose} />}
          {saveOpen && <SaveVenueSheet venue={venue} saveVenue={saveVenue} onClose={() => setSaveOpen(false)}
            onSaved={(saved, existed) => { setSaveOpen(false); setCopied({ venue: saved, existed }); onCopied?.(saved); }} />}
          {/* Above the two buttons at the bottom, which sit above the menu. */}
          {note.floating('bottom-[calc(11rem+env(safe-area-inset-bottom,0px))]')}
          <div aria-hidden={!showDock}
            className={`venue-dock fixed inset-x-0 bottom-0 border-t border-border bg-background/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-3 transition-transform duration-200 motion-reduce:transition-none ${showDock ? 'translate-y-0' : 'pointer-events-none translate-y-full'}`}>
            <div className="mx-auto max-w-2xl">{mainActions(true)}</div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
