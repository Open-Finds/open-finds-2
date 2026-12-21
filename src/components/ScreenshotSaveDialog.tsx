import { Info } from 'lucide-react';
import { QuokkaProgress } from './Quokka';
import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { ShareMessageComposer } from './ShareMessageComposer';
import { QuickSharePanel } from './QuickSharePanel';
import { AddToCollection } from './AddToCollection';
import { AiSaveFeedback, type FeedbackValue } from './AiSaveFeedback';
import { findFromScreenshots, MAX_SCREENSHOTS } from '../lib/aiSaveScreenshots';
import { searchGooglePlaces } from '../lib/apiKeys';
import { quietLocation } from '../lib/geolocation';
import { addVenueToCollection, insertSavedVenue, updateSavedVenue, type SavedVenue } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { isOn, useMdSettings } from '../lib/mdSettings';
import { CollectionChooser } from './MdShareExtras';
import { MdAddToPlan } from './MdAddToPlan';
import { MdPlanButton } from './MdPlanButton';
import { useSamePlaceCheck } from './SamePlaceCheck';
import { recordAiSaveResult, type Outcome, type VenueRating } from '../lib/aiSaveResults';
import { VenueRowEditor } from './VenueRowEditor';
import { UnconfirmedAddressMark } from './UnconfirmedAddressMark';
import { CreatePlanButton, type PlanVenues } from './PlanVenuesDialog';
import { ProviderUnavailableError, waitText } from '../lib/providerErrors';
import { fallbackImage } from '../lib/publicRecommendation.js';
import type { SharedVenue, VenueRow } from '../lib/aiSave';
import { cn } from '../lib/utils';

/** Under an address the person typed themselves (the same words as the link sheet). */
const uncheckedNote = 'Address not checked on Google. Verify before you go!';

/**
 * AI Save for screenshots shared to the app (see aiSaveScreenshots). Its own screen, so the link flow is unchanged.
 * The AI reads the venues once. One venue gets the link sheet's card and four buttons; several are a list to tick.
 * A search box is always there as the backup.
 * Like the link sheet, a message can be written while the pictures are read, and sent with Quick Share after a save.
 */
export function ScreenshotSaveDialog({ count, loadImages, onClose, onPlan, onOpenPlan, link, onSaved, initialMessage = '', onWorking, onBackground, onReady,
  closeRequest = 0, initialCollections = [] }: {
  /** Collections already picked on the link sheet (tracker 13). */
  initialCollections?: string[];
  /** How many pictures were shared (the phone keeps at most MAX_SCREENSHOTS). */
  count: number;
  loadImages: () => Promise<string[]>;
  onClose: () => void;
  /** Create Plan with one venue or several, saved or not. */
  onPlan: PlanVenues;
  /** Tracker 24: View plan after Add to plan. On the phone's share screen this opens the app. */
  onOpenPlan?: (planId: string) => void;
  /** The post the screenshots came from, when AI Save could not read its link: kept on each save. */
  link?: string;
  /** After venues are saved, so the saved list can refresh. */
  onSaved?: () => void;
  /** A message already written on the link sheet before the person switched to screenshots. */
  initialMessage?: string;
  /** The phone's share screen: told while reading, so the back button and the system know a search is running. */
  onWorking?: (working: boolean) => void;
  /** Moves the share screen behind the other app while reading carries on. False when Android refused. */
  onBackground?: () => Promise<boolean>;
  /** Reading finished after the screen went to the background: the phone shows a notification. */
  onReady?: (found: boolean) => void;
  /** Bumped by the phone's back button. */
  closeRequest?: number;
}) {
  const { session } = useAuth();
  const { settings: md } = useMdSettings(session?.user.id);
  const pickCollections = isOn(md, 'collectionEverywhere');
  const [collectionIds, setCollectionIds] = useState<string[]>(initialCollections);
  const attemptId = useRef(crypto.randomUUID());
  const started = useRef(Date.now());
  const [phase, setPhase] = useState<'reading' | 'ready'>('reading');
  const [rows, setRows] = useState<VenueRow[]>([]);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [saved, setSaved] = useState<Record<number, SavedVenue>>({});
  /** Saved venues edited since: the next save updates them. */
  const [changed, setChanged] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState<VenueRow[] | null>(null);
  const [ratings, setRatings] = useState<Record<number, VenueRating>>({});
  const [editingRow, setEditingRow] = useState<number>();
  const usedSearch = useRef(false);
  /** The optional Quick Share message (venue chips stay placeholders until a venue is shared). */
  const [message, setMessage] = useState(initialMessage);
  /** The saved venue being shared with Quick Share, if any. */
  const [sharing, setSharing] = useState<SharedVenue>();
  const edited = useRef(false);
  /** The progress bar: opening the pictures, then the AI reading them (the slow part), then the Google checks. */
  const [ring, setRing] = useState(0);
  /** Closed while reading, where there is no phone share screen to move behind: reading carries on and the sheet comes back. */
  const [hidden, setHidden] = useState(false);
  const [notice, setNotice] = useState('');
  const background = useRef<'asking' | 'waiting' | 'refused'>();
  const working = useRef(true);
  const found = useRef(false);

  useEffect(() => {
    let active = true;
    let foundAny = false;
    void (async () => {
      try {
        const images = await loadImages();
        if (!images.length) throw new Error('unreadable');
        if (active) setRing(0.15);
        const found = await findFromScreenshots(images, attemptId.current, value => {
          if (active) setRing(value);
        });
        if (!active) return;
        setRows(found);
        foundAny = found.length > 0;
        setTicked(new Set(found.flatMap((row, index) => row.verified ? [index] : [])));
        if (!found.length) setError("We couldn't read a venue from these screenshots. Search for it by name below.");
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof ProviderUnavailableError && cause.retryAfterSeconds
          ? `AI Save is busy. ${waitText(cause.retryAfterSeconds)} Or search for the venue below.`
          : cause instanceof Error && cause.message === 'unreadable'
            ? "We couldn't open these pictures. Search for the venue by name below."
            : "We couldn't read these screenshots. Search for the venue by name below.");
      } finally {
        found.current = foundAny;
        if (active) setPhase('ready');
      }
    })();
    return () => { active = false; };
    // Read once per share.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The latest callbacks, for effects that must run only when the reading state changes. */
  const phone = useRef({ onReady, onWorking });
  phone.current = { onReady, onWorking };
  const announce = () => {
    background.current = undefined;
    phone.current.onReady?.(found.current);
  };

  useEffect(() => {
    const reading = phase === 'reading';
    working.current = reading;
    phone.current.onWorking?.(reading);
    if (reading) return;
    setHidden(false);
    setNotice('');
    if (background.current === 'waiting') announce();
    else if (background.current === 'refused') background.current = undefined;
  }, [phase]);

  /** The X, a tap outside and the back button all close. While reading, the reading carries on (as on the link sheet). */
  const close = async () => {
    if (!working.current) return onClose();
    if (!onBackground) return setHidden(true);
    if (background.current === 'asking') return;
    if (background.current === 'refused') return onClose();
    background.current = 'asking';
    const moved = await onBackground().catch(() => false);
    if (!moved) {
      background.current = 'refused';
      setNotice('AI Save could not move to the background. Close again to cancel.');
      return;
    }
    background.current = 'waiting';
    // Reading can finish while the phone is still asking about notifications.
    if (!working.current) announce();
  };
  const closer = useRef(close);
  closer.current = close;
  /** Back presses from before this sheet opened (the count is shared with the link sheet) are not for it. */
  const firstRequest = useRef(closeRequest);
  useEffect(() => {
    if (closeRequest !== firstRequest.current) void closer.current();
  }, [closeRequest]);

  const toggle = (index: number) => setTicked(current => {
    const next = new Set(current);
    if (next.has(index)) next.delete(index); else next.add(index);
    return next;
  });

  const accept = (index: number) => {
    const suggestion = rows[index].suggestion;
    if (!suggestion) return;
    setRows(current => current.map((row, i) => i === index ? {
      venue: { ...row.venue, name: suggestion.name, address: suggestion.address, type: suggestion.type ?? row.venue.type,
        lat: suggestion.lat, lon: suggestion.lon },
      verified: true,
    } : row));
    setTicked(current => new Set(current).add(index));
  };

  const search = async () => {
    const text = query.trim();
    if (!text || searching) return;
    setSearching(true);
    setError('');
    try {
      const places = await searchGooglePlaces(text, attemptId.current, await quietLocation());
      setSearched(places.map(place => ({ venue: { name: place.name, address: place.address, type: place.type ?? 'food', link: '',
        lat: place.lat, lon: place.lon, tags: [] }, verified: true })));
    } catch {
      setError('Search is not available right now. Try again in a moment.');
    } finally {
      setSearching(false);
    }
  };

  const pick = (row: VenueRow) => {
    usedSearch.current = true;
    setRows(current => [...current, row]);
    // Searching beside the only venue found usually means it was the wrong one: it stays in the list, but unticked.
    setTicked(current => new Set(single && !saved[0] ? [] : current).add(rows.length));
    setSearched(null);
    setQuery('');
  };

  /** The user fixed a venue (picked it on Google Maps, or typed it). It is ticked, ready to save. */
  const editRow = (index: number, row: VenueRow) => {
    edited.current = true;
    setRows(current => current.map((old, i) => i === index ? row : old));
    setTicked(current => new Set(current).add(index));
    if (saved[index]) setChanged(current => new Set(current).add(index));
    setEditingRow(undefined);
  };

  const record = (outcome: Outcome, done: SavedVenue[], rated: Record<number, VenueRating>) => {
    void recordAiSaveResult({
      attemptId: attemptId.current, platform: 'other', postKind: 'photo', outcome,
      foundBy: usedSearch.current ? 'manual' : 'ai', venueName: done[0]?.name ?? rows[0]?.venue.name,
      venueCount: done.length || rows.length, savedVenueId: done[0]?.id, edited: edited.current, usedNoneOfThese: false, usedPastedCaption: false,
      durationMs: Date.now() - started.current, venueRatings: Object.keys(rated).length ? Object.values(rated) : undefined,
    });
  };

  /** Found one venue: the same card and buttons as a link with one venue (founder, 17 Dec 2026). */
  const single = rows.length === 1 && !!rows[0].venue.address.trim() && (rows[0].verified || !rows[0].suggestion);
  const isSaved = (index: number) => !!saved[index] && !changed.has(index);
  const waiting = (single ? [0] : [...ticked]).filter(index => !isSaved(index));
  /** The venue as Quick Share and the planner take it: with the post's link, when there is one. */
  const withLink = (venue: SharedVenue): SharedVenue => ({ ...venue, link: link ?? null });
  const samePlace = useSamePlaceCheck();
  const saveSelected = async () => {
    setSaving(true);
    setError('');
    const done = { ...saved };
    const edits = new Set(changed);
    let failed = false;
    let missed = false;
    let wrote = false;
    for (const index of waiting) {
      const { venue } = rows[index];
      try {
        const details = { name: venue.name, address: venue.address, type: venue.type, lat: venue.lat ?? null, lon: venue.lon ?? null };
        // A new save asks first when an old save looks like the same place (21 Dec 2026); closing the window skips it.
        const row = saved[index] ? await updateSavedVenue(saved[index].id, details)
          : await samePlace.guard({ ...details, verified: details.lat != null && details.lon != null },
            () => insertSavedVenue({ ...details, link: link ?? null, tags: [] }));
        if (!row) continue;
        done[index] = row;
        if (pickCollections && !saved[index]) {
          const id = row.id;
          const added = await Promise.allSettled(collectionIds.map(collection => addVenueToCollection(collection, id)));
          if (added.some(result => result.status === 'rejected')) missed = true;
        }
        edits.delete(index);
        wrote = true;
      } catch {
        failed = true;
      }
    }
    setSaved(done);
    setChanged(edits);
    setSaving(false);
    if (failed) setError(waiting.length === 1 ? 'Could not save this venue. Try again.' : 'Some venues were not saved. Try again.');
    else if (missed) setError('Saved, but not in every collection you picked. Use Add to collection on the venue.');
    const list = Object.values(done);
    if (list.length) record(usedSearch.current ? 'searched' : list.length > 1 ? 'multiple' : 'confirmed', list, ratings);
    if (wrote) onSaved?.();
  };

  const rate = (index: number, value: FeedbackValue) => {
    const { name, address } = rows[index].venue;
    const next = { ...ratings, [index]: { name, address, ...value } };
    setRatings(next);
    const list = Object.values(saved);
    record(list.length ? (usedSearch.current ? 'searched' : list.length > 1 ? 'multiple' : 'confirmed') : 'not_saved', list, next);
  };

  const savedList = Object.values(saved);
  if (hidden) return <p role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 rounded-lg border border-border bg-popover p-3 text-center text-sm shadow-2">
    AI Save is still reading your screenshots. It will open here when it's ready.
  </p>;

  return <Dialog open onOpenChange={open => { if (!open) void close(); }}>
    <DialogContent className="isolate focus-visible:outline-none focus-visible:ring-0"
      onOpenAutoFocus={event => { event.preventDefault(); (event.target as HTMLElement).focus(); }}>
      <div>
      <img className="mb-4 size-8 rounded-lg" src={fallbackImage} alt="The Unsaved" />
      <div className="pr-10">
      <DialogTitle>{sharing ? 'Quick Share' : 'AI Save from screenshots'}</DialogTitle>
      <DialogDescription aria-live="polite">
        {sharing ? 'Recommend this venue to a friend.' : phase === 'reading' ? `Reading ${Math.min(count, MAX_SCREENSHOTS)} screenshot${count === 1 ? '' : 's'}…`
          : single ? 'Choose what to do with this venue.' : rows.length ? 'Tick the venues to save.' : 'Search for the venue to save it.'}
      </DialogDescription>
      </div>
      </div>
      {phase === 'reading' && <QuokkaProgress value={ring} />}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {sharing ? <QuickSharePanel venue={sharing} message={message} onMessage={setMessage} onBack={() => setSharing(undefined)} /> : <>
      {count > MAX_SCREENSHOTS && <p className="text-small text-muted-foreground">Only the first {MAX_SCREENSHOTS} screenshots are read.</p>}
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      {phase === 'reading' ? <div className="grid gap-2">
        <p role="note" className="flex items-center gap-2 rounded-md bg-muted p-3 text-small"><Info size={16} aria-hidden="true" className="shrink-0 text-info" />You can close this window. AI Save keeps working in the background.</p>
        <p className="text-small text-muted-foreground">While we read the screenshots, write a message to send with the venue.</p>
        <ShareMessageComposer value={message} onChange={setMessage} />
        {pickCollections && <CollectionChooser selected={collectionIds} onChange={setCollectionIds} note="The venues you save go in here." />}
      </div> : <>
        {single && (editingRow === 0 ? <div className="rounded-lg border border-border bg-card p-3">
          <VenueRowEditor row={rows[0]} attemptId={attemptId.current} onDone={next => editRow(0, next)} onCancel={() => setEditingRow(undefined)} />
        </div> : <>
          <div className="rounded-lg border p-3">
            <div className="flex items-center gap-3">
              <p className="look-heading min-w-0 flex-1 break-words font-semibold">{rows[0].venue.name}</p>
              <Button variant="ghost" size="sm" disabled={saving} onClick={() => setEditingRow(0)}>Edit</Button>
            </div>
            <AiSaveFeedback venueName={rows[0].venue.name} value={ratings[0]} onRate={value => rate(0, value)}>
              <p className="flex items-start gap-1 text-sm">{!rows[0].verified && <UnconfirmedAddressMark />}<span>{rows[0].venue.address}</span></p>
              <p className="text-xs text-muted-foreground">{rows[0].verified ? 'Confirmed on Google Maps' : uncheckedNote}</p>
            </AiSaveFeedback>
          </div>
          <div className="grid grid-cols-2 gap-2 [&>button]:px-2 [&>button]:text-sm">
            <Button disabled={saving || isSaved(0)} onClick={() => void saveSelected()}>
              {saving ? 'Saving…' : isSaved(0) ? 'Saved' : 'Save Venue'}
            </Button>
            <Button variant="outline" onClick={() => setSharing(withLink(rows[0].venue))}>Quick Share</Button>
            <MdPlanButton existing={isOn(md, 'planAfterSave')} onViewPlan={onClose} onOpenPlan={onOpenPlan} venue={withLink(rows[0].venue)} onPlan={onPlan} variant="outline" className={saved[0] ? undefined : 'col-span-2'} disabled={saving}>Create Plan</MdPlanButton>
            {saved[0] && <AddToCollection venueId={saved[0].id} />}
          </div>
          {isOn(md, 'addToPlan') && <MdAddToPlan venue={withLink(rows[0].venue)} onNewPlan={() => onPlan(withLink(rows[0].venue))} />}
        </>)}
        {!single && rows.length > 0 && <div role="group" aria-label="Venues found" className="grid gap-2">
          {rows.map((row, index) => {
            const done = isSaved(index) ? saved[index] : undefined;
            const on = ticked.has(index) || !!done;
            const hasAddress = !!row.venue.address.trim();
            const suggestion = !done && !row.verified ? row.suggestion : undefined;
            if (editingRow === index) return <div key={index} className="rounded-lg border border-border bg-card p-3">
              <VenueRowEditor row={row} attemptId={attemptId.current} onDone={next => editRow(index, next)} onCancel={() => setEditingRow(undefined)} />
            </div>;
            return <div key={index} className={cn('relative rounded-lg border p-3', on ? 'border-primary bg-primary-soft' : 'border-border bg-card')}>
              <button type="button" role="checkbox" aria-checked={on} aria-label={`Save ${row.venue.name}`} disabled={!hasAddress || !!done || saving}
                onClick={() => toggle(index)}
                className="block w-full text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring disabled:cursor-default">
                <span className="look-heading block break-words font-semibold">{row.venue.name}</span>
                <span className="block break-words text-small">{hasAddress ? row.venue.address : 'Not found on Google Maps'}</span>
              </button>
              <AiSaveFeedback venueName={row.venue.name} value={ratings[index]} onRate={value => rate(index, value)}>
                <span className="block text-xs text-muted-foreground">{done ? 'Saved to My Venues'
                  : row.verified ? 'Confirmed on Google Maps' : hasAddress ? uncheckedNote : suggestion ? 'Check the closest match below.' : 'Search for it below to save it.'}</span>
              </AiSaveFeedback>
              {done && <div className="relative mt-2 grid grid-cols-2 gap-2 [&>button]:px-2">
                <Button variant="outline" size="sm" onClick={() => setSharing(withLink(row.venue))}>Quick Share</Button>
                <MdPlanButton existing={isOn(md, 'planAfterSave')} onViewPlan={onClose} onOpenPlan={onOpenPlan} venue={withLink(row.venue)} onPlan={onPlan} variant="outline" size="sm" aria-label={`Create Plan with ${row.venue.name}`}>Create Plan</MdPlanButton>
                <AddToCollection venueId={done.id} size="sm" className="col-span-2" />
              </div>}
              {hasAddress && isOn(md, 'addToPlan') && <MdAddToPlan className="relative mt-3" venue={{ ...row.venue, link: link ?? null }}
                onNewPlan={() => onPlan(withLink(row.venue))} />}
              {suggestion && <div className="relative mt-3 grid gap-1 rounded-md border border-border bg-background p-3">
                <p className="text-small text-muted-foreground">Is this it? Google's closest match:</p>
                <p className="look-heading break-words text-small font-semibold">{suggestion.name}</p>
                <p className="break-words text-small">{suggestion.address}</p>
                <Button variant="outline" size="sm" className="mt-1 w-fit" disabled={saving} onClick={() => accept(index)}
                  aria-label={`Yes, use this: ${suggestion.name}`}>Yes, use this</Button>
              </div>}
              {!done && <div className="relative mt-2 grid grid-cols-2 gap-2 [&>button]:px-2">
                {hasAddress && <MdPlanButton existing={isOn(md, 'planAfterSave')} onViewPlan={onClose} onOpenPlan={onOpenPlan} venue={withLink(row.venue)} onPlan={onPlan} variant="outline" size="sm" disabled={saving} aria-label={`Create Plan with ${row.venue.name}`}>Create Plan</MdPlanButton>}
                <Button variant="outline" size="sm" disabled={saving} aria-label={`Edit ${row.venue.name}`}
                  onClick={() => setEditingRow(index)}>Edit</Button>
              </div>}
            </div>;
          })}
        </div>}
        {pickCollections && waiting.length > 0 && <CollectionChooser selected={collectionIds} onChange={setCollectionIds} note="The venues you save go in here." />}
        {!single && rows.length > 0 && <Button disabled={saving || editingRow !== undefined || waiting.length === 0} onClick={() => void saveSelected()}>
          {saving ? 'Saving…' : `Save selected (${waiting.length})`}
        </Button>}
        {/* One new plan from the venues Google confirmed, and any saved here. */}
        {!single && <CreatePlanButton disabled={saving || editingRow !== undefined} onPlan={onPlan}
          venues={rows.flatMap((row, index) => row.venue.address.trim() && (row.verified || saved[index]) ? withLink(row.venue) : [])} />}
        {/* Editing has its own search and Done, so these step aside. */}
        {editingRow === undefined && <><div className="grid gap-2 rounded-lg border p-3">
          <label className="text-label" htmlFor="screenshot-place-search">Search Google Maps</label>
          <div className="flex gap-2">
            <Input id="screenshot-place-search" maxLength={200} value={query} placeholder="Venue name and suburb or city"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void search(); } }} />
            <Button type="button" variant="outline" disabled={searching || !query.trim() || saving} onClick={() => void search()}>
              {searching ? 'Searching…' : 'Search'}
            </Button>
          </div>
          {searched && (searched.length ? <div className="grid gap-2">
            {searched.map((row, index) => <Button key={index} type="button" variant="outline" className="h-auto justify-start whitespace-normal py-2 text-left"
              onClick={() => pick(row)}>
              <span className="grid min-w-0"><span className="look-heading break-words font-semibold">{row.venue.name}</span>
                <span className="break-words text-muted-foreground">{row.venue.address}</span></span>
            </Button>)}
          </div> : <p className="text-small text-muted-foreground">No places found. Try adding the suburb or city.</p>)}
        </div>
        <Button variant="ghost" onClick={onClose}>{savedList.length ? 'Done' : 'Close'}</Button></>}
      </>}
      </>}
    </DialogContent>
    {samePlace.window}
  </Dialog>;
}
