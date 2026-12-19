import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { AddToCalendar } from './AddToCalendar';
import { ScreenshotSaveDialog } from './ScreenshotSaveDialog';
import { CollectionChooser, LayoutPicker } from './MdShareExtras';
import { useAuth } from '../context/AuthContext';
import { addVenueToCollection, createPlan, createStops, type Plan, type Stop } from '../lib/supabase';
import { endFields } from '../lib/eventTiming';
import { getShareUrl } from '../lib/invite';
import { formatTime, parseLocalDate } from '../lib/time';
import { localDate } from '../lib/planner';
import { sendRecommendationMessage, saveSharedVenue, type SharedVenue } from '../lib/aiSave';
import { announceSaved } from '../lib/askCollection';
import { searchGooglePlaces, type GooglePlaceChoice } from '../lib/apiKeys';
import { quietLocation } from '../lib/geolocation';
import { attemptIdFor } from '../lib/attemptId';
import { shrinkImages } from '../lib/screenshotImages';
import { MAX_SCREENSHOTS } from '../lib/aiSaveScreenshots';
import { extractFromText, mapsLink, type TextExtraction } from '../lib/textExtract';
import { DEFAULT_LAYOUT, QUICK_ACTIONS, allLayouts, isOn, quickActions, renderLayout, useMdSettings, type QuickAction } from '../lib/mdSettings';
import { cn } from '../lib/utils';
import { QUICK_ICONS as ICONS } from '../lib/quickButton';


export type QuickEventDetails = { title: string; date: string; startTime: string; endTime: string; where: string; address: string; notes?: string };

const niceDate = (date: string) => date ? parseLocalDate(date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
const niceTime = (start: string, end: string) => [start && formatTime(start), end && formatTime(end)].filter(Boolean).join(' – ');

/**
 * MD's Settings, tracker 8: the middle button. `request` rises each time it is pressed; with one action ticked it opens that
 * action, with several it shows a menu. Quick Find, saving a link and the planner belong to the app, so they are handed back.
 */
export function MdQuickActions({ request, onQuickFind, onSaveLink, onCreatePlan, onPlan, onOpenPlan, onSaved }: {
  request: number;
  onQuickFind: () => void;
  onSaveLink: () => void;
  onCreatePlan: () => void;
  /** Create Plan with a venue read from screenshots, saved or not. */
  onPlan: (venue: SharedVenue) => void;
  onOpenPlan: (planId: string) => void;
  onSaved: () => void;
}) {
  const { session } = useAuth();
  const { settings } = useMdSettings(session?.user.id);
  const [menu, setMenu] = useState(false);
  const [paste, setPaste] = useState(false);
  const [event, setEvent] = useState<QuickEventDetails | null>(null);
  const [shots, setShots] = useState<{ images: string[]; count: number }>();
  const [error, setError] = useState('');
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const actions = quickActions(settings);

  const run = (action: QuickAction) => {
    setMenu(false);
    setError('');
    if (action === 'quickFind') onQuickFind();
    else if (action === 'saveLink') onSaveLink();
    else if (action === 'createPlan') onCreatePlan();
    else if (action === 'uploadImage') gallery.current?.click();
    else if (action === 'takePhoto') camera.current?.click();
    else if (action === 'pasteText') setPaste(true);
    else setEvent({ title: '', date: '', startTime: '', endTime: '', where: '', address: '' });
  };

  const seen = useRef(request);
  useEffect(() => {
    if (request === seen.current) return;
    seen.current = request;
    if (actions.length === 1) run(actions[0]);
    else setMenu(true);
    // Only a new press opens anything.
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) return;
    void shrinkImages(files, MAX_SCREENSHOTS).then(images => {
      if (images.length) setShots({ images, count: files.length });
      else setError("We couldn't open those pictures. Try other ones.");
    });
  };

  return <>
    <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={event => pick(event.target)} />
    <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={event => pick(event.target)} />
    {error && <p role="alert" className="fixed inset-x-4 bottom-24 z-50 rounded-lg border border-border bg-popover p-3 text-small shadow-2">{error}</p>}
    <Dialog open={menu} onOpenChange={setMenu}>
      <DialogContent>
        <DialogTitle>What do you want to do?</DialogTitle>
        <DialogDescription className="sr-only">Choose an action</DialogDescription>
        <div className="grid gap-2">
          {QUICK_ACTIONS.filter(action => actions.includes(action.id)).map(action => {
            const Icon = ICONS[action.id];
            return <button key={action.id} type="button" onClick={() => run(action.id)}
              className="flex min-h-12 w-full items-center gap-3 rounded-md border border-border bg-card px-4 text-left text-label hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Icon size={20} aria-hidden="true" />{action.label}
            </button>;
          })}
        </div>
      </DialogContent>
    </Dialog>
    {shots && <ScreenshotSaveDialog count={shots.count} loadImages={async () => shots.images} onClose={() => setShots(undefined)} onSaved={onSaved}
      onPlan={venue => { setShots(undefined); onPlan(venue); }} />}
    {paste && <PasteTextDialog onClose={() => setPaste(false)} onSaved={onSaved}
      onPlan={details => { setPaste(false); setEvent(details); }} />}
    {event && <QuickEventDialog initial={event} onClose={() => setEvent(null)} onOpenPlan={id => { setEvent(null); onOpenPlan(id); }} />}
  </>;
}

/** Tracker 12: an event with no saved venue, shared with your layouts and addable to anyone's calendar. */
export function QuickEventDialog({ initial, venue, initialMessage = '', initialLayoutId = DEFAULT_LAYOUT.id, onClose, onOpenPlan }: {
  initial: QuickEventDetails;
  /** Tracker 17: the plan is for this venue, and is checked here before anything is shared. */
  venue?: { type: string; link?: string | null };
  initialMessage?: string;
  initialLayoutId?: string;
  onClose: () => void;
  onOpenPlan: (planId: string) => void;
}) {
  const { session, displayName } = useAuth();
  const { settings } = useMdSettings(session?.user.id);
  const [details, setDetails] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ plan: Plan; stops: Stop[] }>();
  const [message, setMessage] = useState(initialMessage);
  const [layoutId, setLayoutId] = useState(initialLayoutId);
  const [status, setStatus] = useState('');
  const set = (key: keyof QuickEventDetails) => (event: { target: { value: string } }) => setDetails(current => ({ ...current, [key]: event.target.value }));

  const create = async () => {
    if (busy) return;
    const title = details.title.trim();
    if (!title) return setError('Give the event a name.');
    const date = details.date || localDate();
    const startTime = details.startTime || '19:00';
    setBusy(true); setError('');
    try {
      const where = details.where.trim();
      const address = details.address.trim();
      const timing = endFields({ date, startTime, endTime: details.endTime, endNextDay: !!details.endTime && details.endTime <= startTime });
      const plan = await createPlan({ title, date, location: [where, address].filter(Boolean).join(', ') || null, host_name: displayName || 'You', type: venue?.type ?? 'other', status: 'active', ...timing });
      // The event page and calendar read the time and place from a stop, so the event gets one stop for its place.
      const stops = await createStops(plan.id, [{ name: where || title, address: address || where || 'Location to be confirmed', time: startTime, vibe_link: venue?.link ?? null, sort_order: 0 }]);
      setCreated({ plan, stops });
      setDetails(current => ({ ...current, date, startTime }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't create the event. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const layouts = allLayouts(settings);
  const layout = layouts.find(item => item.id === layoutId) ?? layouts[0];
  const place = [details.where.trim(), details.address.trim()].filter(Boolean).join(', ');
  const when = [niceDate(details.date), niceTime(details.startTime, details.endTime)].filter(Boolean).join(', ');
  const text = created ? renderLayout(layout.template, {
    message, name: details.title.trim(), address: [when, place].filter(Boolean).join(' · '), link: getShareUrl(created.plan.id), date: niceDate(details.date), time: niceTime(details.startTime, details.endTime),
  }) : '';

  const share = async () => {
    if (!text) return;
    setStatus('');
    try {
      const result = await sendRecommendationMessage(text);
      if (result === 'copied') setStatus('Message copied. Paste it into your chat.');
    } catch { setStatus("Couldn't share. Try again."); }
  };

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogTitle>{created ? 'Event created' : venue ? 'Check the plan' : 'Quick event'}</DialogTitle>
      <DialogDescription>{created ? 'Share it with your layout, or add it to your calendar. Friends can open the link and add it to theirs.' : venue ? 'Fix anything that needs it. You share it on the next screen.' : 'No venue needed. Just the name, when and where.'}</DialogDescription>
      {!created ? <div className="grid gap-3">
        <label className="grid gap-1 text-label" htmlFor="qe-title">Event name<Input id="qe-title" maxLength={120} placeholder="Lunch with family" value={details.title} onChange={set('title')} /></label>
        <label className="grid gap-1 text-label" htmlFor="qe-date">Date <span className="text-small font-normal text-muted-foreground">· today if blank</span><Input id="qe-date" type="date" value={details.date} onChange={set('date')} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-label" htmlFor="qe-start">Start <span className="text-small font-normal text-muted-foreground">· 7 pm if blank</span><Input id="qe-start" type="time" value={details.startTime} onChange={set('startTime')} /></label>
          <label className="grid gap-1 text-label" htmlFor="qe-end">End <span className="text-small font-normal text-muted-foreground">· optional</span><Input id="qe-end" type="time" value={details.endTime} onChange={set('endTime')} /></label>
        </div>
        <label className="grid gap-1 text-label" htmlFor="qe-where">Where <span className="text-small font-normal text-muted-foreground">· optional</span><Input id="qe-where" maxLength={120} placeholder="My sister's place" value={details.where} onChange={set('where')} /></label>
        <label className="grid gap-1 text-label" htmlFor="qe-address">Address <span className="text-small font-normal text-muted-foreground">· optional</span><Input id="qe-address" maxLength={300} value={details.address} onChange={set('address')} /></label>
        {details.notes && <p className="text-small text-muted-foreground">From the message: {details.notes}</p>}
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
        <Button disabled={busy || !details.title.trim()} onClick={() => void create()}>{busy ? 'Creating…' : venue ? 'Create plan' : 'Create event'}</Button>
      </div> : <div className="grid gap-3">
        <label className="grid gap-1 text-label" htmlFor="qe-message">Your message<Textarea id="qe-message" rows={2} maxLength={280} placeholder="Write a message" value={message} onChange={event => setMessage(event.target.value)} /></label>
        {layouts.length > 1 && <LayoutPicker settings={settings} value={layout.id} onChange={setLayoutId} />}
        <div className="grid gap-1">
          <p className="text-label">Message to send</p>
          <pre className="whitespace-pre-wrap break-words rounded-md border border-border bg-muted p-3 text-small">{text}</pre>
        </div>
        {status && <p role="status" className="text-small text-muted-foreground">{status}</p>}
        <Button onClick={() => void share()}>Quick Share</Button>
        <AddToCalendar plan={created.plan} stops={created.stops} />
        <Button variant="outline" onClick={() => onOpenPlan(created.plan.id)}>Open event</Button>
      </div>}
    </DialogContent>
  </Dialog>;
}

/** Trackers 10 and 11: paste a message, AI reads it, its best guess is always shown, then save the venue or plan. */
export function PasteTextDialog({ onClose, onSaved, onPlan }: {
  onClose: () => void;
  onSaved: () => void;
  onPlan: (details: QuickEventDetails) => void;
}) {
  const [body, setBody] = useState('');
  const [reading, setReading] = useState(false);
  const [found, setFound] = useState<TextExtraction>();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [places, setPlaces] = useState<GooglePlaceChoice[]>([]);
  const [chosen, setChosen] = useState<GooglePlaceChoice>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  // Tracker 13: collections, picked before or after the text is read.
  const { session } = useAuth();
  const { settings } = useMdSettings(session?.user.id);
  const pickCollections = isOn(settings, 'collectionEverywhere');
  const [collectionIds, setCollectionIds] = useState<string[]>([]);

  const read = async () => {
    if (reading || !body.trim()) return;
    setReading(true); setError(''); setSaved(false); setChosen(undefined); setPlaces([]);
    try {
      const result = await extractFromText(body);
      setFound(result);
      setName(result.venueName);
      setAddress(result.address);
      if (result.venueName) {
        // Google's places for the guess, to tap. The guess stays on screen whatever Google says.
        const attemptId = await attemptIdFor(`text:${body.trim().slice(0, 4000)}`).catch(() => undefined);
        void searchGooglePlaces([result.venueName, result.address].filter(Boolean).join(', '), attemptId, await quietLocation(), 5)
          .then(setPlaces).catch(() => setPlaces([]));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't read that text. Try again.");
    } finally {
      setReading(false);
    }
  };

  const save = async () => {
    if (!found || saving || !name.trim() || !address.trim()) return;
    setSaving(true); setError('');
    try {
      const venue = chosen && chosen.name === name && chosen.address === address
        ? { name: chosen.name, address: chosen.address, type: chosen.type ?? found.type, lat: chosen.lat, lon: chosen.lon, venueToken: chosen.venueToken }
        : { name: name.trim(), address: address.trim(), type: found.type, lat: null, lon: null };
      const link = mapsLink(venue.name, venue.address);
      const row = await saveSharedVenue({ ...venue, link, tags: [] }, link);
      setSaved(true);
      onSaved();
      announceSaved(row);
      if (pickCollections) {
        // The venue stays saved even when a collection could not take it.
        const added = await Promise.allSettled(collectionIds.map(id => addVenueToCollection(id, row.id)));
        if (added.some(result => result.status === 'rejected')) setError('The venue is saved, but not in every collection you picked.');
      }
    } catch {
      setError("Couldn't save the venue. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const verified = !!chosen && chosen.name === name && chosen.address === address;

  return <Dialog open onOpenChange={open => { if (!open && !reading && !saving) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogTitle>Paste text</DialogTitle>
      <DialogDescription>Paste a message with the details. AI reads the place, date and time.</DialogDescription>
      <label className="grid gap-1 text-label" htmlFor="paste-text">Message
        <Textarea id="paste-text" rows={5} maxLength={4000} value={body} onChange={event => setBody(event.target.value)}
          placeholder="Xmas lunch is on 19/12 from 2-6pm at…" />
      </label>
      <Button variant="ai" disabled={reading || !body.trim()} onClick={() => void read()}><Sparkles aria-hidden="true" />{reading ? 'Reading…' : 'Read details'}</Button>
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      {pickCollections && !saved && <CollectionChooser selected={collectionIds} onChange={setCollectionIds} note="Save venue puts it in here too." />}
      {found && <div className="grid gap-3">
        <div className="grid gap-2 rounded-lg border border-border p-3">
          <p className="text-label">{found.venueName ? "AI's best guess" : 'No place found in the text'}</p>
          {found.isEvent && <p className="text-small">{found.title}{found.date || found.startTime ? ` · ${[niceDate(found.date), niceTime(found.startTime, found.endTime)].filter(Boolean).join(', ')}` : ''}</p>}
          <label className="grid gap-1 text-small" htmlFor="paste-name">Venue or place<Input id="paste-name" maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
          <label className="grid gap-1 text-small" htmlFor="paste-address">Address<Input id="paste-address" maxLength={300} value={address} placeholder="Add the address to save it" onChange={event => setAddress(event.target.value)} /></label>
          <p className="text-small text-muted-foreground">{verified ? 'Confirmed on Google Maps.' : 'Not checked on Google. Pick a match below, or check it before you go.'}</p>
          {found.notes && <p className="text-small text-muted-foreground">{found.notes}</p>}
        </div>
        {places.length > 0 && <div className="grid gap-2" role="radiogroup" aria-label="Google matches">
          <p className="text-label">Google matches</p>
          {places.map((place, index) => {
            const on = chosen === place;
            return <button key={index} type="button" role="radio" aria-checked={on}
              onClick={() => { setChosen(place); setName(place.name); setAddress(place.address); }}
              className={cn('rounded-md border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', on ? 'border-primary bg-primary-soft' : 'border-border bg-card')}>
              <span className="block text-label">{place.name}</span><span className="block text-small text-muted-foreground">{place.address}</span>
            </button>;
          })}
        </div>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" disabled={saving || saved || !name.trim() || !address.trim()} onClick={() => void save()}>
            {saved ? 'Saved to My Venues' : saving ? 'Saving…' : 'Save venue'}
          </Button>
          <Button onClick={() => onPlan({ title: found.title || name, date: found.date, startTime: found.startTime, endTime: found.endTime, where: name, address, notes: found.notes })}>
            Create plan
          </Button>
        </div>
      </div>}
    </DialogContent>
  </Dialog>;
}
