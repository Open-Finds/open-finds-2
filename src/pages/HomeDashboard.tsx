import { useEffect, useState } from 'react';
import { BrandWordmark } from '../components/BrandWordmark';
import { ArrowRight, Bookmark, CalendarDays, ChevronRight, Heart, Plus, Utensils } from 'lucide-react';
import {
  fetchSavedVenues, fetchAllPlans, fetchInvitedPlanIds, fetchPlansByIds, fetchStops, fetchRsvps,
  sortStops, updateSavedVenue, type SavedVenue, type Plan, type Rsvp,
} from '../lib/supabase';
import { localDate, type PlannerMode } from '../lib/planner';
import { useAuth } from '../context/AuthContext';
import { LoadError } from '../components/LoadError';
import { formatTime, parseLocalDate } from '../lib/time';
import { isAllDay } from '../lib/allDay';
import { VenueDetails } from '../components/VenueDetails';
import { HeaderActions } from '../components/HeaderActions';
import { VenueThumb } from '../components/VenueThumb';
import { UnconfirmedAddressMark } from '../components/UnconfirmedAddressMark';
import { CATEGORY_SHORT, categoryOf } from '../lib/taxonomy';
import { addressUnchecked } from '../lib/venuePage';
import { hasCached, useCachedState, useOnline, useRefreshOnReturn } from '../lib/cache';
import { OfflineNote } from '../components/OfflineNote';

const favouriteTag = 'Favourite';
const isFavourite = (tag: string) => tag.trim().toLowerCase() === favouriteTag.toLowerCase();

export function HomeDashboard({
  onPlan, onVenues, onEvent, onEvents, onSettings, onSave, onNotifications, unreadCount,
}: {
  onPlan: (mode?: PlannerMode, seed?: SavedVenue) => void;
  onVenues: () => void;
  onEvent: (id: string) => void;
  onEvents: () => void;
  onSettings: () => void;
  onSave: () => void;
  onNotifications: () => void;
  unreadCount: number;
}) {
  const { displayName, session } = useAuth();
  const [detail, setDetail] = useState<SavedVenue | null>(null);
  // Kept on the phone (founder, 8 Dec): Home shows the last copy at once and
  // refreshes behind it. "venues" is the same copy the Venues tab keeps.
  const [venues, setVenues] = useCachedState<SavedVenue[]>('venues', []);
  const [plans, setPlans] = useCachedState<Plan[]>('home:plans', []);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(() => hasCached('home:plans') ? 'ready' : 'loading');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const online = useOnline();
  const [nextExtra, setNextExtra] = useCachedState<{ id: string; time: string; going: Rsvp[] | null }>('home:next', { id: '', time: '', going: null });
  const [savingFavourite, setSavingFavourite] = useState<string | null>(null);
  const [favouriteError, setFavouriteError] = useState(false);

  useEffect(() => {
    let live = true;
    setRefreshFailed(false);
    // Saved venues and plans each show as soon as they arrive, not when both have.
    const venuesDone = fetchSavedVenues().then(saved => { if (live) setVenues(saved); });
    const plansDone = Promise.all([fetchAllPlans(), fetchInvitedPlanIds().then(fetchPlansByIds)]).then(([own, invited]) => {
      if (!live) return;
      setPlans([...new Map([...own, ...invited].map(plan => [plan.id, plan])).values()]
        .filter(plan => !plan.canceled && plan.date >= localDate()).sort((a, b) => a.date.localeCompare(b.date)));
      setState('ready');
    });
    Promise.all([venuesDone, plansDone]).catch(() => {
      if (!live) return;
      // With a copy on screen, say so quietly instead of replacing it with an error.
      if (hasCached('home:plans')) { setState('ready'); setRefreshFailed(true); } else setState('error');
    });
    return () => { live = false; };
  }, [retry, setPlans, setVenues]);
  // Quietly up to date when the signal comes back or the app is reopened.
  useRefreshOnReturn(() => setRetry(count => count + 1));

  // The copy may be from yesterday: past plans drop off straight away.
  const today = localDate();
  const upcoming = plans.filter(plan => plan.date >= today);
  const next = upcoming[0];
  const nextId = next?.id;
  const nextEnd = next?.end_time;
  const nextTime = nextExtra.id === nextId ? nextExtra.time : '';
  const going = nextExtra.id === nextId ? nextExtra.going : null;
  useEffect(() => {
    if (!nextId) return;
    let live = true;
    void Promise.all([
      fetchStops(nextId).then(stops => isAllDay({ end_time: nextEnd }, stops) ? 'All day' : sortStops(stops)[0]?.time).catch(() => undefined),
      fetchRsvps(nextId).then(rsvps => rsvps.filter(rsvp => rsvp.status === 'in')).catch(() => undefined),
    ]).then(([time, people]) => {
      if (!live) return;
      setNextExtra(prev => {
        const same = prev.id === nextId;
        return {
          id: nextId,
          time: time ? formatTime(time) : time === undefined && same ? prev.time : '',
          going: people ?? (same ? prev.going : null),
        };
      });
    });
    return () => { live = false; };
  }, [nextId, nextEnd, retry, setNextExtra]);

  const updateVenue = (updated: SavedVenue) => setVenues(current => current.map(venue => venue.id === updated.id ? updated : venue));
  const toggleFavourite = async (venue: SavedVenue) => {
    const tags = venue.tags ?? [];
    setSavingFavourite(venue.id);
    setFavouriteError(false);
    try {
      updateVenue(await updateSavedVenue(venue.id, {
        tags: tags.some(isFavourite) ? tags.filter(tag => !isFavourite(tag)) : [...tags, favouriteTag],
      }));
    } catch {
      setFavouriteError(true);
    } finally {
      setSavingFavourite(null);
    }
  };

  const visited = venues.filter(venue => venue.visited).length;
  const percentage = venues.length ? Math.round(visited / venues.length * 100) : 0;
  const firstName = displayName?.trim().split(/\s+/)[0] || 'there';
  const avatar = session?.user.user_metadata?.avatar_url ?? session?.user.user_metadata?.picture;

  return (
    <main className="ux-page reference-home">
      {detail && <VenueDetails venue={detail} owned={detail.user_id === session?.user.id}
        checkAddress
        onClose={() => setDetail(null)} onPlan={() => { onPlan('saved', detail); setDetail(null); }}
        onSaved={updated => { setDetail(updated); updateVenue(updated); }}
        related={venues} onOpenVenue={setDetail}
        unreadCount={unreadCount} onNotifications={onNotifications} onSettings={onSettings} />}

      <header className="reference-header">
        <BrandWordmark className="reference-wordmark" />
        <HeaderActions unreadCount={unreadCount} onNotifications={onNotifications} onSettings={onSettings} tour />
      </header>

      <div className="reference-greeting">
        <div className="min-w-0">
          <h1>Hi, <span className="reference-stroke">{firstName}</span></h1>
          <p>{new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        {/* Just the person's picture: Settings is the menu button above. */}
        <span className="reference-avatar" aria-hidden>
          <span>{firstName.slice(0, 1).toUpperCase()}</span>
          {typeof avatar === 'string' && /^https:\/\//i.test(avatar) && <img src={avatar} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} />}
        </span>
      </div>

      {state === 'ready' && (!online || refreshFailed) && <OfflineNote offline={!online} onRetry={() => setRetry(count => count + 1)} />}
      {state === 'loading' ? <p role="status" className="py-6 text-muted-foreground">Getting your next good plan ready…</p>
        : state === 'error' ? <LoadError onRetry={() => { setState('loading'); setRetry(count => count + 1); }} /> : <>
          {next ? (
            <button type="button" className="reference-panel reference-next" onClick={() => onEvent(next.id)}>
              <span className="reference-event-icon"><Utensils size={28} /></span>
              <span className="min-w-0">
                <span className="reference-badge">Next up · {parseLocalDate(next.date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span className="reference-event-title">{next.title}</span>
                <span className="reference-event-meta">{[nextTime, next.location].filter(Boolean).join(' · ') || 'Meet-up details inside'}</span>
                {going && going.length > 0 && <span className="reference-going">
                  {going.slice(0, 3).map(person => <span aria-hidden key={person.id}>{person.name.trim().charAt(0).toUpperCase()}</span>)}
                  <strong>{going.length} going</strong>
                </span>}
              </span>
              <ChevronRight size={22} aria-hidden />
            </button>
          ) : (
            <button type="button" className="reference-panel reference-next flow-box" onClick={() => onPlan()}>
              <span className="reference-event-icon"><CalendarDays size={27} /></span>
              <span><span className="reference-event-title">Make a plan</span><span className="reference-event-meta">No upcoming events yet.</span></span>
              <ChevronRight size={22} aria-hidden />
            </button>
          )}

          <div className="reference-stats">
            <button type="button" className="reference-panel reference-stat" onClick={onVenues}>
              <strong className="reference-stroke">{venues.length}</strong><Bookmark aria-hidden /><span>Saved venues</span>
            </button>
            <button type="button" className="reference-panel reference-stat" onClick={onEvents}>
              <strong>{upcoming.length}</strong><CalendarDays aria-hidden /><span>Upcoming events</span>
            </button>
          </div>

          {/* Tap to turn more saves real: opens Create plan (founder, 8 Dec). */}
          <button type="button" className="reference-panel reference-progress w-full text-left" onClick={() => onPlan()} aria-label={`Turned real: ${visited} of ${venues.length} saved venues visited. Create a plan`}>
            <span><strong>{visited}/{venues.length}</strong><span className="reference-progress-title">Turned real</span></span>
            <span className="reference-progress-note">{percentage}% of saved venues visited<ChevronRight size={16} aria-hidden /></span>
            <progress aria-hidden value={visited} max={venues.length || 1} />
          </button>

          <section className="reference-recommendations" aria-labelledby="ready-title">
            <div className="reference-section-heading">
              <h2 id="ready-title" className="reference-stroke">Ready when you are</h2>
              <button type="button" onClick={onVenues}>All venues ({venues.length}) <ChevronRight size={15} aria-hidden /></button>
            </div>
            {favouriteError && <p role="alert" className="mb-2 text-small text-destructive-text">Could not update the favourite. Try again.</p>}
            {venues.length ? (
              <div className="reference-venues">
                {venues.slice(0, 2).map(venue => {
                  const favourite = venue.tags?.some(isFavourite) ?? false;
                  return <article key={venue.id} className="reference-panel reference-venue">
                    <div className="reference-venue-cover">
                      <Utensils size={26} aria-hidden className="reference-photo-placeholder" />
                      <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at}
                        canFetch={venue.user_id === session?.user.id} className="reference-photo" />
                      <span className="reference-badge">{CATEGORY_SHORT[categoryOf(venue)]}</span>
                      <button type="button" className="reference-heart" aria-label={`Favourite ${venue.name}`} aria-pressed={favourite}
                        disabled={savingFavourite !== null} onClick={() => void toggleFavourite(venue)}>
                        <Heart size={19} fill={favourite ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                    <div className="reference-venue-body">
                      <button type="button" className="reference-venue-name" onClick={() => setDetail(venue)}>{venue.name}</button>
                      <p>{venue.address}{addressUnchecked(venue) && <> <UnconfirmedAddressMark /></>}</p>
                      <button type="button" className="reference-plan" aria-label={`Plan it at ${venue.name}`} onClick={() => onPlan('saved', venue)}>
                        Plan It <ArrowRight size={16} aria-hidden />
                      </button>
                    </div>
                  </article>;
                })}
              </div>
            ) : (
              <div className="reference-panel p-4">
                <p className="text-small text-muted-foreground">Save a place to see it here.</p>
                <button type="button" data-tour="save-venue" onClick={onSave} className="btn-primary mt-2"><Plus size={17} />Save Venues</button>
              </div>
            )}
          </section>
        </>}
    </main>
  );
}
