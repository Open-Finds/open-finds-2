import { Info } from 'lucide-react';
import { ProgressBorder } from './ProgressBorder';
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
import { addVenueToCollection, insertSavedVenue, type SavedVenue } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { isOn, useMdSettings } from '../lib/mdSettings';
import { CollectionChooser } from './MdShareExtras';
import { MdAddToPlan } from './MdAddToPlan';
import { recordAiSaveResult, type Outcome, type VenueRating } from '../lib/aiSaveResults';
import { VenueRowEditor } from './VenueRowEditor';
import { ProviderUnavailableError, waitText } from '../lib/providerErrors';
import { fallbackImage } from '../lib/publicRecommendation.js';
import type { SharedVenue, VenueRow } from '../lib/aiSave';
import { cn } from '../lib/utils';

/**
 * AI Save for screenshots shared to the app (see aiSaveScreenshots). Its own screen, so the link flow is unchanged.
 * The AI reads the venues once; the user ticks which to save. A search box is always there as the backup.
 * Like the link sheet, a message can be written while the pictures are read, and sent with Quick Share after a save.
 */
export function ScreenshotSaveDialog({ count, loadImages, onClose, link, onSaved, initialMessage = '', onWorking, onBackground, onReady,
  closeRequest = 0, onPlan, initialCollections = [] }: {
  /** MD's Settings, tracker 16: start a new plan with one of the venues. */
  onPlan?: (venue: SharedVenue) => void;
  /** Collections already picked on the link sheet (tracker 13). */
  initialCollections?: string[];
  /** How many pictures were shared (the phone keeps at most MAX_SCREENSHOTS). */
  count: number;
  loadImages: () => Promise<string[]>;
  onClose: () => void;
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
  /** The loading ring: opening the pictures, then the AI reading them (the slow part), then the Google checks. */
  const [ring, setRing] = useState(0);
  const [ringFilled, setRingFilled] = useState(false);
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
    setTicked(current => new Set(current).add(rows.length));
    setSearched(null);
    setQuery('');
  };

  /** The user fixed a venue (picked it on Google Maps, or typed it). It is ticked, ready to save. */
  const editRow = (index: number, row: VenueRow) => {
    edited.current = true;
    setRows(current => current.map((old, i) => i === index ? row : old));
    setTicked(current => new Set(current).add(index));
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

  const waiting = [...ticked].filter(index => !saved[index]);
  const saveSelected = async () => {
    setSaving(true);
    setError('');
    const done = { ...saved };
    let failed = false;
    let missed = false;
    for (const index of waiting) {
      const { venue } = rows[index];
      try {
        done[index] = await insertSavedVenue({
          name: venue.name, address: venue.address, type: venue.type, link: link ?? null, lat: venue.lat ?? null, lon: venue.lon ?? null, tags: [],
        });
        if (pickCollections) {
          const id = done[index].id;
          const added = await Promise.allSettled(collectionIds.map(collection => addVenueToCollection(collection, id)));
          if (added.some(result => result.status === 'rejected')) missed = true;
        }
      } catch {
        failed = true;
      }
    }
    setSaved(done);
    setSaving(false);
    if (failed) setError('Some venues were not saved. Try again.');
    else if (missed) setError('Saved, but not in every collection you picked. Use Add to collection on the venue.');
    const list = Object.values(done);
    if (list.length) record(usedSearch.current ? 'searched' : list.length > 1 ? 'multiple' : 'confirmed', list, ratings);
    if (list.length > Object.keys(saved).length) onSaved?.();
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
      {(phase === 'reading' || !ringFilled) && <ProgressBorder value={ring} done={phase !== 'reading'}
        onFilled={() => setRingFilled(true)} />}
      <div>
      <img className="mb-4 size-8 rounded-lg" src={fallbackImage} alt="The Unsaved" />
      <div className="pr-10">
      <DialogTitle>{sharing ? 'Quick Share' : 'AI Save from screenshots'}</DialogTitle>
      <DialogDescription aria-live="polite">
        {sharing ? 'Recommend this venue to a friend.' : phase === 'reading' ? `Reading ${Math.min(count, MAX_SCREENSHOTS)} screenshot${count === 1 ? '' : 's'}…`
          : rows.length ? 'Tick the venues to save.' : 'Search for the venue to save it.'}
      </DialogDescription>
      </div>
      </div>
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
        {rows.length > 0 && <div role="group" aria-label="Venues found" className="grid gap-2">
          {rows.map((row, index) => {
            const done = saved[index];
            const on = ticked.has(index) || !!done;
            const hasAddress = !!row.venue.address.trim();
            const suggestion = !done && !row.verified ? row.suggestion : undefined;
            if (editingRow === index) return <div key={index} className="rounded-lg border border-border bg-card p-3">
              <VenueRowEditor row={row} attemptId={attemptId.current} onDone={next => editRow(index, next)} onCancel={() => setEditingRow(undefined)} />
            </div>;
            return <div key={index} className={cn('rounded-lg border p-3', on ? 'border-primary bg-primary-soft' : 'border-border bg-card')}>
              <button type="button" role="checkbox" aria-checked={on} aria-label={`Save ${row.venue.name}`} disabled={!hasAddress || !!done || saving}
                onClick={() => toggle(index)}
                className="-m-3 flex w-[calc(100%+1.5rem)] min-w-0 items-start gap-3 rounded-lg p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default">
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{row.venue.name}</span>
                  <span className="block break-words text-small">{hasAddress ? row.venue.address : 'Not found on Google Maps'}</span>
                  <span className="block text-small text-muted-foreground">{done ? 'Saved to My Venues'
                    : row.verified ? 'Confirmed on Google Maps' : suggestion ? 'Check the closest match below.' : 'Search for it below to save it.'}</span>
                </span>
              </button>
              {done && <div className="relative mt-3 grid grid-cols-2 gap-2 [&>button]:px-2">
                <Button variant="outline" onClick={() => setSharing({ ...row.venue, link: link ?? null })}>Quick Share</Button>
                <AddToCollection venueId={done.id} />
              </div>}
              {hasAddress && isOn(md, 'addToPlan') && <MdAddToPlan className="relative mt-3" venue={{ ...row.venue, link: link ?? null }}
                onNewPlan={onPlan && (() => onPlan({ ...row.venue, link: link ?? null }))} />}
              {suggestion && <div className="mt-3 grid gap-1 rounded-md border border-border bg-background p-3">
                <p className="text-small text-muted-foreground">Is this it? Google's closest match:</p>
                <p className="break-words text-small font-semibold">{suggestion.name}</p>
                <p className="break-words text-small">{suggestion.address}</p>
                <Button variant="outline" size="sm" className="mt-1 w-fit" disabled={saving} onClick={() => accept(index)}
                  aria-label={`Yes, use this: ${suggestion.name}`}>Yes, use this</Button>
              </div>}
              <div className="relative mt-3">
                <AiSaveFeedback venueName={row.venue.name} value={ratings[index]} onRate={value => rate(index, value)}>
                  {!done && !row.verified && <Button variant="outline" disabled={saving} aria-label={`Edit ${row.venue.name}`}
                    onClick={() => setEditingRow(index)}>Edit</Button>}
                </AiSaveFeedback>
              </div>
            </div>;
          })}
        </div>}
        {pickCollections && waiting.length > 0 && <CollectionChooser selected={collectionIds} onChange={setCollectionIds} note="The venues you save go in here." />}
        {rows.length > 0 && <Button disabled={saving || editingRow !== undefined || waiting.length === 0} onClick={() => void saveSelected()}>
          {saving ? 'Saving…' : `Save selected (${waiting.length})`}
        </Button>}
        <div className="grid gap-2 rounded-lg border p-3">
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
              <span className="grid min-w-0"><span className="break-words font-semibold">{row.venue.name}</span>
                <span className="break-words text-muted-foreground">{row.venue.address}</span></span>
            </Button>)}
          </div> : <p className="text-small text-muted-foreground">No places found. Try adding the suburb or city.</p>)}
        </div>
        <Button variant="ghost" onClick={onClose}>{savedList.length ? 'Done' : 'Close'}</Button>
      </>}
      </>}
    </DialogContent>
  </Dialog>;
}
