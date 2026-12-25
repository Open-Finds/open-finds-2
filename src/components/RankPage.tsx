import { useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, MapPin, Share2 } from 'lucide-react';
import { ALBUM_PLACES_MAX, type MemoryPlace, type MemoryStop } from '../lib/supabase';
import { memoryProblem } from '../lib/memoryPlaces';
import { moveOne, putIn, takeOut, TIER_LOOK, TIERS, type Ranked, type Tier } from '../lib/ranking';
import { drawRanking } from '../lib/rankingPicture';
import { sharePicture } from '../lib/sharePicture';
import { suburbOf } from '../lib/venuePage';
import { FullPage } from './FullPage';
import { Media } from './Media';
import { PlaceSearch } from './PlaceSearch';
import { SegmentedControl } from './ui/segmented-control';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

type PhotoOf = (id: string) => string | null;

/** S to D as buttons: where a shop goes. */
export function TierButtons({ value, name, onChoose }: { value: Tier | null; name: string; onChoose: (tier: Tier) => void }) {
  return <div role="group" aria-label={`Rank ${name}`} className="grid grid-cols-5 gap-2">{TIERS.map((t) => <button key={t} type="button" aria-pressed={value === t} aria-label={`Put ${name} in ${t}`} onClick={() => onChoose(t)}
    className={`look-heading grid min-h-12 place-items-center rounded-md text-heading ${TIER_LOOK[t]} ${value === t ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background' : ''}`}>{t}</button>)}</div>;
}

export function ShopPicture({ url, className }: { url: string | null; className: string }) {
  return <span className={`block shrink-0 overflow-hidden rounded-md bg-muted ${className}`}>{url ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-muted-foreground"><MapPin size={22} aria-hidden /></span>}</span>;
}

/** An album's shops, best first: the same list as S to D or as 1, 2, 3. Only whoever made the album changes it (founder, 25 Dec 2026). */
export function RankPage({ title, stops, list, photoOf, host, error, nameless, onName, onChange, onOff, onBack }: {
  title: string; stops: MemoryStop[]; list: Ranked[]; photoOf: PhotoOf;
  /** Whoever made the album, when it isn't me. */
  host: string | null; error: string;
  /** Photos without a shop: naming it is how they join the ranking. */
  nameless: { id: string; photo: string; url: string | null }[]; onName: (photo: string, to: MemoryStop | MemoryPlace) => Promise<string>;
  onChange?: (list: Ranked[]) => void; onOff?: () => Promise<void>; onBack: () => void;
}) {
  const [view, setView] = useState<'tiers' | 'numbers'>('tiers');
  const [asked, setAsked] = useState<string | null>(null);
  /** The photo whose shop is being chosen. */
  const [naming, setNaming] = useState<typeof nameless[number] | null>(null);
  const [nameError, setNameError] = useState('');
  const [busy, setBusy] = useState<'share' | 'off' | 'name' | null>(null);
  const [note, setNote] = useState('');
  const byId = new Map(stops.map((s) => [s.id, s]));
  const waiting = stops.filter((s) => !list.some((r) => r.id === s.id));
  const chosen = asked ? byId.get(asked) : undefined, now = list.find((r) => r.id === asked)?.tier ?? null;
  const share = async () => {
    setBusy('share'); setNote('');
    try { if (await sharePicture(await drawRanking(title, list, (id) => ({ name: byId.get(id)!.name, url: photoOf(id) })), title) === 'saved') setNote('Saved to your downloads.'); }
    catch { setNote('That could not be shared. Try again.'); }
    setBusy(null);
  };
  // Its shop first, then straight on to where that goes.
  const name = async (to: MemoryStop | MemoryPlace) => {
    setBusy('name'); setNameError('');
    try { const id = await onName(naming!.id, to); setNaming(null); setAsked(id); } catch (e) { setNameError(memoryProblem(e, 'That could not be saved. Check your connection and try again.')); }
    setBusy(null);
  };
  const cup = (stop: MemoryStop) => {
    const inside = <><ShopPicture url={photoOf(stop.id)} className="aspect-square w-full" /><span className="mt-1 line-clamp-2 text-small font-semibold leading-tight">{stop.name}</span></>;
    return <li key={stop.id} className="min-w-0">{onChange ? <button type="button" className="block w-full text-center" aria-label={`Rank ${stop.name}`} onClick={() => setAsked(stop.id)}>{inside}</button> : <div className="text-center">{inside}</div>}</li>;
  };
  return <FullPage title={title} onBack={onBack} footer={list.length > 0 && <>
      {note && <p role="status" className="mb-2 text-center text-small text-muted-foreground">{note}</p>}
      <button type="button" className="btn-primary btn-lg w-full" disabled={!!busy} onClick={() => void share()}>{busy === 'share' ? <Loader2 size={19} className="animate-spin" aria-hidden /> : <Share2 size={19} aria-hidden />}Share ranking</button></>}>
    <p className="mt-3 text-small text-muted-foreground">{onChange ? stops.length ? 'Tap a shop to say where it goes. Only you can change this.' : 'Tap a photo below, say which shop it is, then rank it. Only you can change this.' : `Ranked by ${host}.`}</p>
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
    <SegmentedControl tone="brand" className="mt-3 w-full auto-cols-fr" ariaLabel="How to show the ranking" value={view} onChange={setView} options={[{ value: 'tiers', label: 'S A B C D' }, { value: 'numbers', label: '1 2 3' }]} />
    {view === 'tiers' ? <ul className="mt-4 grid gap-2" aria-label="Ranking">{TIERS.map((t) => { const here = list.filter((r) => r.tier === t); return <li key={t} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-2">
        <span className={`look-heading grid place-items-center rounded-md text-title ${TIER_LOOK[t]}`}>{t}</span>
        <div className="min-h-20 rounded-md border border-border bg-card p-2">{here.length ? <ul aria-label={`In ${t}`} className="grid grid-cols-3 gap-2 sm:grid-cols-5">{here.map((r) => cup(byId.get(r.id)!))}</ul> : <p className="grid min-h-16 items-center pl-2 text-small text-muted-foreground">Nothing here yet</p>}</div></li>; })}</ul>
      : list.length ? <ol className="mt-3" aria-label="Ranking">{list.map((r, i) => { const stop = byId.get(r.id)!; return <li key={r.id} className="flex items-center gap-3 border-b border-border py-2">
          <span className="look-heading w-9 shrink-0 text-center text-title tabular-nums">{i + 1}</span>
          <ShopPicture url={photoOf(r.id)} className="size-14" />
          <div className="min-w-0 flex-1"><p className="font-semibold leading-tight">{stop.name}</p><p className="text-small text-muted-foreground">{[suburbOf(stop.address), r.tier].filter(Boolean).join(' · ')}</p></div>
          {onChange && ([-1, 1] as const).map((by) => <button key={by} type="button" className="grid size-11 shrink-0 place-items-center rounded-md bg-info-soft text-info disabled:opacity-40" disabled={!list[i + by]} aria-label={`Move ${stop.name} ${by < 0 ? 'up' : 'down'}`} onClick={() => onChange(moveOne(list, r.id, by))}>{by < 0 ? <ArrowUp size={19} aria-hidden /> : <ArrowDown size={19} aria-hidden />}</button>)}
        </li>; })}</ol> : <p className="mt-6 text-center text-small text-muted-foreground">Nothing ranked yet.</p>}
    {onChange && waiting.length > 0 && <section aria-label="Not ranked yet" className="mt-5"><h2 className="look-heading mb-2 text-heading">Not ranked yet</h2><ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">{waiting.map(cup)}</ul></section>}
    {onChange && nameless.length > 0 && <section aria-label="Photos without a shop" className="mt-5"><h2 className="look-heading text-heading">Which shop are these?</h2><p className="mb-2 text-small text-muted-foreground">Tap one to add its shop and rank it.</p>
      <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">{nameless.map((p, i) => <li key={p.id}><button type="button" className="relative block aspect-square w-full overflow-hidden rounded-md bg-muted" aria-label={`Add the shop for photo ${i + 1} of ${nameless.length}`} onClick={() => { setNameError(''); setNaming(p); }}>{p.url && <Media name={p.photo} url={p.url} className="size-full object-cover" />}</button></li>)}</ul></section>}
    {onOff && <><button type="button" className="btn-ghost mt-6 w-full text-muted-foreground" disabled={!!busy} onClick={() => { setBusy('off'); void onOff().finally(() => setBusy(null)); }}>{busy === 'off' && <Loader2 size={16} className="animate-spin" aria-hidden />}Don't rank this album</button>
      <p className="text-center text-small text-muted-foreground">Your list is kept if you turn it back on.</p></>}

    <Dialog open={!!naming} onOpenChange={(o) => { if (!o && !busy) setNaming(null); }}>
      <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Which shop is this?</DialogTitle><DialogDescription>Next, you say where it goes.</DialogDescription></DialogHeader>
        {naming && <>{naming.url && <span className="relative mx-auto block size-28 overflow-hidden rounded-md bg-muted"><Media name={naming.photo} url={naming.url} className="size-full object-cover" /></span>}
          {stops.length < ALBUM_PLACES_MAX && <PlaceSearch chosen={stops} disabled={!!busy} onAdd={(to) => void name(to)} />}
          {stops.length > 0 && <div className="max-h-[32dvh] overflow-y-auto"><p className="mb-2 text-label">In this album</p><ul className="grid gap-2">{stops.map((s) => <li key={s.id}><button type="button" className="flex min-h-12 w-full items-center gap-2 rounded-md border border-border px-4 text-left font-semibold" disabled={!!busy} onClick={() => void name(s)}><MapPin size={17} className="shrink-0 text-primary-text" aria-hidden />{s.name}</button></li>)}</ul></div>}
          {nameError && <p role="alert" className="text-small text-destructive-text">{nameError}</p>}</>}</DialogContent>
    </Dialog>
    <Dialog open={!!chosen} onOpenChange={(o) => { if (!o) setAsked(null); }}>
      <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>{chosen?.name}</DialogTitle><DialogDescription>Where does it go?</DialogDescription></DialogHeader>
        {chosen && <><ShopPicture url={photoOf(chosen.id)} className="mx-auto size-28" />
          <TierButtons value={now} name={chosen.name} onChoose={(t) => { onChange?.(putIn(list, chosen.id, t)); setAsked(null); }} />
          {now && <button type="button" className="btn-ghost min-h-11 w-full text-destructive-text" onClick={() => { onChange?.(takeOut(list, chosen.id)); setAsked(null); }}>Take it off the ranking</button>}</>}</DialogContent>
    </Dialog>
  </FullPage>;
}
