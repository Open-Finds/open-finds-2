import { useEffect, useState } from 'react';
import { ChevronRight, LocateFixed, MapPin, Minus, Plus, Search, Shuffle } from 'lucide-react';
import { geocodeAddress } from '../../lib/apiKeys';
import { CATEGORY_ICONS } from '../../lib/categoryIcons';
import type { Coord } from '../../lib/geolocation';
import { CATEGORIES, CATEGORY_LABELS, emptyDraft, randomSaved, venueKey, type Category, type PlannerVenue } from '../../lib/planner';
import { SYDNEY, readPlace, shortPlace } from '../../lib/quickFind';
import { locateFromSaves, suburbOf, suburbsOf } from '../../lib/suburbs';
import type { SavedVenue } from '../../lib/supabase';
import { estimateSeconds } from '../../lib/travel';
import { mixTotal } from '../../lib/trip';
import { brandKey } from '../../lib/venueBranches';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { PlaceThumb, PlanPage, SearchBox, SectionTitle, TextButton, Tick } from './Calm';
import { useToast } from './useToast';

type Counts = Record<Category, number>;
// Where it starts and how far it goes, remembered on this phone.
const startKey = (owner: string) => `unsaved:random-night-start:${owner}`;
export type SurpriseResult = { picks: PlannerVenue[]; counts: Counts; also: boolean; inReach: (v: PlannerVenue) => boolean };

function readStart(owner: string): { place: string; minutes: number } {
  try { const v = JSON.parse(localStorage.getItem(startKey(owner)) ?? 'null'); if (v && typeof v.place === 'string' && Number.isInteger(v.minutes)) return v; } catch { /* none */ }
  return { place: '', minutes: 30 };
}

/** Surprise me: where from, how far and what kinds; then the picks, to shuffle before they go in (founder, 22 Dec). */
export function SurprisePage({ owner, saved, pool, planned, loading, room, day, startCounts, here, onLocate, emptyDays, only, onAllSaves, onBack, onAdd }: {
  owner: string; saved: SavedVenue[];
  /** Every save it may pick from, and the places already in the plan, which don't come up again. */
  pool: PlannerVenue[]; planned: PlannerVenue[]; loading: boolean;
  room: number; day: string; startCounts: Counts;
  here: Coord | null; onLocate: () => Promise<boolean>;
  /** The plan's other days with nothing on them. */
  emptyDays: string[];
  /** The collection it is kept to, if the plan was started from one. */
  only: string | null; onAllSaves: () => void;
  onBack: () => void; onAdd: (result: SurpriseResult) => void;
}) {
  const [counts, setCounts] = useState<Counts>(() => { let left = room; return Object.fromEntries(CATEGORIES.map((c) => { const n = Math.min(left, startCounts[c]); left -= n; return [c, n]; })) as Counts; });
  const [place, setPlace] = useState(() => readStart(owner).place);
  const [placeAt, setPlaceAt] = useState<Coord | null>(null);
  const [minutes, setMinutes] = useState(() => readStart(owner).minutes);
  // No travel limit, for this visit only: next time starts at the limit again.
  const [anywhere, setAnywhere] = useState(false);
  const [picks, setPicks] = useState<PlannerVenue[] | null>(null);
  const [short, setShort] = useState('');
  const [also, setAlso] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, showToast] = useToast();
  useEffect(() => { try { localStorage.setItem(startKey(owner), JSON.stringify({ place, minutes })); } catch { /* optional */ } }, [owner, place, minutes]);
  // A suburb remembered from last time is found in the saves once they load, with no lookup.
  useEffect(() => { if (place && !placeAt && saved.length) setPlaceAt(locateFromSaves(place, saved)); }, [place, placeAt, saved]);

  // With nothing chosen and no location it starts where Discover looks, or Sydney, and never quietly drops the distance (founder, 30 Dec
  // 2026). Not for somebody whose places are all somewhere else.
  const [usual] = useState(() => { const last = readPlace(owner); return last?.coord ? { coord: last.coord, label: last.source === 'suburb' ? shortPlace(last.label) : 'Near you' } : SYDNEY; });
  const start = pool.some((v) => v.lat != null && v.lon != null && estimateSeconds(usual.coord, { lat: v.lat, lon: v.lon }, 'driving') <= 3600) || !pool.length ? usual : null;
  const origin = anywhere ? null : place ? placeAt : here ?? start?.coord ?? null;
  const limited = !anywhere && (!!place || !!here || !!start), from = place || (here ? 'My location' : start?.label);
  const reach = (at: Coord | null) => (v: PlannerVenue) => !at || (v.lat != null && v.lon != null && estimateSeconds(at, { lat: v.lat, lon: v.lon }, 'driving') <= minutes * 60);
  const inPlan = new Set(planned.map(venueKey)); const chains = new Set(planned.map(brandKey).filter(Boolean));
  const free = pool.filter((v) => !inPlan.has(venueKey(v)) && !chains.has(brandKey(v)));
  const near = free.filter(reach(origin));
  const wanted = mixTotal(counts);
  const draw = (from: PlannerVenue[], mix: Partial<Counts>, at: Coord | null, by?: PlannerVenue) => randomSaved({ ...emptyDraft(), counts: { ...emptyDraft().counts, ...mix } }, from, Math.random, at, by && { lat: by.lat!, lon: by.lon! });

  const roll = async (noLimit = anywhere) => {
    let at = noLimit ? null : origin;
    // Nothing is looked up until now: a place that isn't in the saves is found once, then remembered.
    if (!noLimit && place && !at) {
      setBusy(true);
      at = await geocodeAddress(place).catch(() => null);
      setBusy(false);
      if (!at) { showToast({ text: `Couldn't find “${place}”. Choose another starting place.` }); return; }
      setPlaceAt(at);
    }
    const got = draw(free.filter(reach(at)), counts, at, planned.find((p) => p.lat != null && p.lon != null));
    const missing = CATEGORIES.filter((c) => got.filter((v) => v.category === c).length < counts[c]).map((c) => CATEGORY_LABELS[c].toLowerCase());
    setShort(missing.length ? `Found ${got.length} of ${wanted}. Not enough ${missing.join(', ')}${at ? ' within reach' : ' saved'}.` : '');
    setPicks(got);
    window.scrollTo?.({ top: 0 });
  };
  const swap = (v: PlannerVenue) => {
    const others = picks!.filter((p) => p !== v);
    const next = draw(near.filter((x) => x.category === v.category && !picks!.some((p) => venueKey(p) === venueKey(x)) && !others.some((p) => brandKey(p) && brandKey(p) === brandKey(x))), { [v.category]: 1 }, origin, [...others, ...planned].find((p) => p.lat != null && p.lon != null))[0];
    if (next) setPicks(picks!.map((p) => (p === v ? next : p)));
    else showToast({ text: `No other ${CATEGORY_LABELS[v.category].toLowerCase()} place ${origin ? 'in reach' : 'saved'}.` });
  };

  if (picks) return <PlanPage key="picks" title="Your surprise" note={day} onBack={() => setPicks(null)} toast={toast}
    dock={picks.length > 0 && <button type="button" className="btn-primary w-full shadow-2" onClick={() => onAdd({ picks, counts, also: also && emptyDays.length > 0, inReach: reach(origin) })}>{picks.length === 1 ? 'Add this place' : `Add these ${picks.length} places`}</button>}>
    {short && <p role="status" className="text-muted-foreground">{short}{origin && <> <TextButton onClick={() => { setAnywhere(true); void roll(true); }}>Look anywhere</TextButton></>}</p>}
    {picks.length ? <ul aria-label="Your surprise">{picks.map((v) => <li key={venueKey(v)} className="flex min-h-[68px] items-center gap-3 border-b border-border py-2">
      <PlaceThumb category={v.category} raw={saved.find((s) => s.id === v.id)} />
      <span className="min-w-0 flex-1"><span className="block truncate text-label">{v.name}</span><span className="block truncate text-small text-muted-foreground">{CATEGORY_LABELS[v.category]} · {suburbOf(v.address) ?? v.address}</span></span>
      <button type="button" className="grid size-11 shrink-0 place-items-center text-info" aria-label={`Shuffle ${v.name}`} onClick={() => swap(v)}><Shuffle size={20} aria-hidden /></button>
    </li>)}</ul> : <p className="py-4 text-muted-foreground">Nothing saved fits that. Try a longer trip or other kinds.</p>}
    <div className="flex justify-between gap-3"><TextButton disabled={busy} onClick={() => void roll()}>Shuffle all</TextButton><TextButton onClick={() => setPicks(null)}>Change the mix</TextButton></div>
    {picks.length > 0 && emptyDays.length > 0 && <button type="button" role="checkbox" aria-checked={also} onClick={() => setAlso(!also)} className="mt-2 flex min-h-[52px] w-full items-center gap-3 border-y border-border text-left">
      <span className="min-w-0 flex-1">Surprise me on {emptyDays.length > 3 ? `the other ${emptyDays.length} empty days` : emptyDays.join(' and ')} too</span><Tick on={also} /></button>}
  </PlanPage>;

  const q = query.trim(); const suburbs = suburbsOf(saved).filter((s) => s.toLowerCase().includes(q.toLowerCase()));
  const settle = (next: { place: string; at: Coord | null; anywhere: boolean }) => { setPlace(next.place); setPlaceAt(next.at); setAnywhere(next.anywhere); setChoosing(false); };
  const option = (name: string, on: boolean, icon: JSX.Element, pick: () => void) => <button key={name} type="button" aria-pressed={on} disabled={busy} onClick={pick} className="flex min-h-12 w-full items-center gap-3 border-b border-border text-left last:border-b-0">
    <span className="shrink-0 text-info">{icon}</span><span className="min-w-0 flex-1 truncate">{name}</span>{on && <Tick on />}</button>;
  const mine = async () => { setBusy(true); const ok = !!here || await onLocate(); setBusy(false); if (ok) settle({ place: '', at: null, anywhere: false }); else setNote("Couldn't get your location. Search a suburb instead."); };
  const lookUp = async () => { setBusy(true); const at = locateFromSaves(q, saved) ?? await geocodeAddress(q).catch(() => null); setBusy(false); if (at) settle({ place: q, at, anywhere: false }); else setNote(`Couldn't find “${q}”. Check the spelling, or choose Anywhere.`); };

  return <PlanPage key="mix" title="Surprise me" note={day} onBack={onBack} toast={toast}
    dock={<button type="button" className="btn-primary w-full shadow-2" disabled={!wanted || loading || busy} onClick={() => void roll()}>{busy ? 'Finding…' : wanted ? `Pick ${wanted} ${wanted === 1 ? 'place' : 'places'} for me` : 'Choose at least one'}</button>}>
    <button type="button" className="flex min-h-[52px] w-full items-center gap-3 border-b border-border text-left" onClick={() => { setQuery(''); setNote(''); setChoosing(true); }}>
      <span>Starting from</span><span className="min-w-0 flex-1 truncate text-right text-label">{limited ? from : 'Anywhere'}</span><ChevronRight size={18} className="shrink-0 text-info" aria-hidden /></button>
    {limited && <div className="flex min-h-[52px] items-center gap-3 border-b border-border">
      <label htmlFor="surprise-minutes" className="shrink-0 tabular-nums">Up to <span className="text-label">{minutes} min</span> drive</label>
      <input id="surprise-minutes" type="range" min={5} max={60} step={5} value={minutes} aria-valuetext={`${minutes} minutes' drive`} onChange={(e) => setMinutes(Number(e.target.value))} className="h-11 w-full min-w-0 flex-1 accent-primary" />
    </div>}
    {only && <p className="flex items-center justify-between gap-3 text-small text-muted-foreground">Only from {only}<TextButton onClick={onAllSaves}>All saves</TextButton></p>}
    <SectionTitle>What are you in the mood for?</SectionTitle>
    <ul>{CATEGORIES.map((c) => {
      const Icon = CATEGORY_ICONS[c]; const n = near.filter((v) => v.category === c).length;
      return <li key={c} className="flex min-h-14 items-center gap-3 border-b border-border">
        <Icon size={20} className="shrink-0 text-info" aria-hidden />
        <span className="min-w-0 flex-1"><span className="block text-label">{CATEGORY_LABELS[c]}</span><span className="block text-small tabular-nums text-muted-foreground">{loading ? 'Loading…' : `${n} saved${origin ? ' in reach' : ''}`}</span></span>
        <span className="flex shrink-0 items-center">
          <button type="button" className={counts[c] ? 'grid size-11 place-items-center text-info' : 'invisible size-11'} aria-label={`Less ${CATEGORY_LABELS[c]}`} onClick={() => setCounts({ ...counts, [c]: counts[c] - 1 })}><Minus size={20} aria-hidden /></button>
          <output className="w-6 text-center text-label tabular-nums" aria-label={`${CATEGORY_LABELS[c]} places`}>{counts[c]}</output>
          <button type="button" className="grid size-11 place-items-center text-info" aria-label={`More ${CATEGORY_LABELS[c]}`} disabled={loading || wanted >= room || counts[c] >= free.filter((v) => v.category === c).length} onClick={() => setCounts({ ...counts, [c]: counts[c] + 1 })}><Plus size={20} aria-hidden /></button>
        </span>
      </li>;
    })}</ul>
    <Dialog open={choosing} onOpenChange={setChoosing}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle className="plain-title">Starting from</DialogTitle><DialogDescription className="sr-only">Choose where the surprise starts.</DialogDescription></DialogHeader>
      <SearchBox label="Search a suburb" value={query} onChange={(text) => { setQuery(text); setNote(''); }} />
      {note && <p role="alert" className="text-small text-destructive-text">{note}</p>}
      <div className="max-h-64 overflow-y-auto overscroll-contain">
        {!q && option('My location', limited && !place && !!here, <LocateFixed size={18} aria-hidden />, () => void mine())}
        {!q && !place && !here && start && option(start.label, limited, <MapPin size={18} aria-hidden />, () => settle({ place: '', at: null, anywhere: false }))}
        {!q && option('Anywhere', !limited, <Shuffle size={18} aria-hidden />, () => settle({ place: '', at: null, anywhere: true }))}
        {suburbs.filter((s) => place || here || !start || s !== start.label).map((s) => option(s, limited && place === s, <MapPin size={18} aria-hidden />, () => settle({ place: s, at: locateFromSaves(s, saved), anywhere: false })))}
        {q && !suburbs.some((s) => s.toLowerCase() === q.toLowerCase()) && option(`Search for “${q}”`, false, <Search size={18} aria-hidden />, () => void lookUp())}
      </div>
    </DialogContent></Dialog>
  </PlanPage>;
}
