import { useEffect, useRef, useState, type MouseEvent as Click, type PointerEvent as Press } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Loader2, Move, Pencil, Share2, Trash2, X } from 'lucide-react';
import type { Shot } from '../lib/albums';
import type { MemoryStop } from '../lib/supabase';
import { dropAt, dropIn, moveOne, putIn, sameRanking, takeOut, TIER_LOOK, TIERS, type Ranked, type Tier } from '../lib/ranking';
import { drawRanking } from '../lib/rankingPicture';
import { sharePicture } from '../lib/sharePicture';
import { useUndoNote } from '../lib/undoNote';
import { suburbOf } from '../lib/venuePage';
import { wiggleWithSpeed } from '../lib/wiggle';
import { ToName } from './AlbumPlaces';
import { FullPage } from './FullPage';
import { MoreMenu } from './MoreMenu';
import { QuickRank } from './QuickRank';
import { ShopPicture } from './ShopPicture';
import { ShopWindow } from './ShopWindow';
import { TierButtons } from './TierButtons';
import { SegmentedControl } from './ui/segmented-control';
import { Dialog, DialogContent } from './ui/dialog';

/** How long a finger holds a shop before it comes loose, so scrolling never starts it. */
const HOLD = 260;
/** This close to the top or bottom, a dragged shop scrolls the list. */
const EDGE = 80;
type Hand = { id: string; x: number; y: number; fromX: number; fromY: number; mouse: boolean; on: boolean; /** It has been away from the edges, so they scroll now: not on its way up from the bar. */ inside?: boolean; el: Element; timer?: number };

/**
 * An album's shops, best first: the same list as S to D or as 1, 2, 3. Whoever made the album holds a shop and drags it, or
 * ranks them one at a time (founder, 25 Dec 2026).
 */
export function RankPage({ title, stops, list, waiting, photoOf, shotsOf, link, onComments, host, error, toName, onName, onWrong, onRemove, onChange, onOff, onBack }: {
  title: string; stops: MemoryStop[]; list: Ranked[];
  /** The shops with photos and no rank yet. */
  waiting: MemoryStop[]; photoOf: (id: string) => string | null;
  /** A shop's photos, to look at and talk about; null until they are known. */
  shotsOf: (id: string) => Shot[] | null; link: (photo: string) => string | null | undefined; onComments: (id: string, count: number) => void;
  /** Whoever made the album, when it isn't me. */
  host: string | null; error: string;
  /** Photos I can still give a shop: that is how it joins the ranking. */
  toName: { count: number; picture: string | null }; onName: () => void;
  onWrong: (stop: MemoryStop) => void; onRemove: (stop: MemoryStop) => void;
  onChange?: (list: Ranked[]) => void; onOff?: () => Promise<void>; onBack: () => void;
}) {
  const [view, setView] = useState<'tiers' | 'numbers'>('tiers');
  /** The shop in the window, kept while it closes, and the small picture it grew from. */
  const [asked, setAsked] = useState<string | null>(null), [up, setUp] = useState(false), from = useRef<DOMRect | null>(null);
  const look = (id: string) => (e: Click<HTMLElement>) => { if (wasHeld.current) { wasHeld.current = false; return; } clear(); from.current = e.currentTarget.querySelector('[data-picture]')?.getBoundingClientRect() ?? null; setAsked(id); setUp(true); };
  /** Going through these, one at a time. */
  const [quick, setQuick] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<'share' | 'off' | null>(null);
  const { node, say, clear } = useUndoNote();
  const byId = new Map(stops.map((s) => [s.id, s]));
  const chosen = asked ? byId.get(asked) : undefined, spot = list.findIndex((r) => r.id === asked), now = list[spot]?.tier ?? null;
  const share = async () => {
    setBusy('share'); clear();
    try { if (await sharePicture(await drawRanking(title, list, (id) => ({ name: byId.get(id)!.name, url: photoOf(id) })), title) === 'saved') say('Saved to your downloads.'); }
    catch { say('That could not be shared. Try again.'); }
    setBusy(null);
  };
  /** Every change can be taken back. */
  const change = (next: Ranked[], id: string) => {
    if (sameRanking(next, list)) return;
    const before = list, at = next.findIndex((r) => r.id === id), name = byId.get(id)!.name;
    onChange!(next); say(at < 0 ? `${name} is off the ranking` : `${name} is number ${at + 1}, in ${next[at].tier}`, () => onChange!(before));
  };

  /* ── Hold and drag ── */
  const root = useRef<HTMLElement | null>(null), ghost = useRef<HTMLDivElement>(null), hand = useRef<Hand | null>(null);
  /** The tap that ends a hold must not open the shop. */
  const wasHeld = useRef(false);
  /** In the list the whole row is in hand: how wide it is, and where the finger has it. */
  const [held, setHeldAs] = useState<{ id: string; row: { w: number; left: number; top: number } | null } | null>(null);
  const heldId = held?.id ?? null;
  /** The list as it would be, if it were let go here. */
  const [preview, setPreview] = useState<Ranked[] | null>(null);
  const latest = useRef({ list, view, preview, change });
  latest.current = { list, view, preview, change };
  // While dragging, the page underneath stays still. On the shop itself: it is drawn again in another row, and a touch
  // keeps talking to the one it began on.
  const [still] = useState(() => (e: Event) => { if (hand.current?.on && e.cancelable) e.preventDefault(); });
  const lift = useRef(() => {});
  const grab = (id: string) => (e: Press<HTMLElement>) => {
    wasHeld.current = false;
    if (!onChange || e.button || hand.current) return;
    const mouse = e.pointerType === 'mouse', el = e.target as Element;
    el.addEventListener('touchmove', still, { passive: false });
    hand.current = { id, x: e.clientX, y: e.clientY, fromX: e.clientX, fromY: e.clientY, mouse, on: false, el, timer: mouse ? undefined : window.setTimeout(() => lift.current(), HOLD) };
  };
  const tap = (act: () => void) => () => { if (wasHeld.current) { wasHeld.current = false; return; } act(); };
  const canDrag = !!onChange;
  useEffect(() => {
    if (!canDrag) return;
    let frame = 0, wiggle = wiggleWithSpeed();
    const show = (next: Ranked[] | null) => { const was = latest.current.preview; if (next && was ? sameRanking(next, was) : next === was) return; latest.current.preview = next; setPreview(next); };
    const aim = () => {
      const h = hand.current!, el = root.current, box = el?.closest('.overflow-y-auto')?.getBoundingClientRect(), { list: base } = latest.current;
      if (ghost.current) ghost.current.style.transform = `translate(${h.x}px, ${h.y}px)`;
      if (!el || !box) return;
      // Let go outside the list: nothing changes.
      if (h.y > box.bottom || h.y < box.top) { show(null); return; }
      const others = (from: Element) => Array.from(from.querySelectorAll<HTMLElement>('[data-shop]')).filter((s) => s.dataset.shop !== h.id);
      if (latest.current.view === 'numbers') {
        const before = others(el).find((s) => { const r = s.getBoundingClientRect(); return h.y < r.top + r.height / 2; });
        show(dropAt(base, h.id, before?.dataset.shop ?? null)); return;
      }
      const row = Array.from(el.querySelectorAll<HTMLElement>('[data-tier]')).find((t) => { const r = t.getBoundingClientRect(); return h.y >= r.top - 4 && h.y <= r.bottom + 4; });
      if (!row) return;
      const before = others(row).find((s) => { const r = s.getBoundingClientRect(); return h.y < r.top || (h.y <= r.bottom && h.x < r.left + r.width / 2); });
      show(dropIn(base, h.id, row.dataset.tier as Tier, before?.dataset.shop ?? null));
    };
    const follow = () => {
      const h = hand.current, scroller = root.current?.closest('.overflow-y-auto');
      if (!h?.on) return;
      const box = scroller?.getBoundingClientRect();
      const by = !box ? 0 : h.y < box.top + EDGE ? h.y - box.top - EDGE : h.y > box.bottom - EDGE && h.y <= box.bottom ? h.y - box.bottom + EDGE : 0;
      if (box && !by && h.y < box.bottom) h.inside = true;
      if (by && h.inside) scroller!.scrollTop += Math.max(-10, Math.min(10, by / 6));
      aim(); wiggle(h.x, h.y);
      frame = requestAnimationFrame(follow);
    };
    const rowOf = (h: Hand) => {
      if (latest.current.view !== 'numbers' || !root.current) return null;
      const box = h.el.closest('[data-shop]')?.getBoundingClientRect(), w = root.current.getBoundingClientRect().width;
      // From the bar at the bottom there is no row yet: it is held at its picture.
      return box ? { w: box.width, left: h.fromX - box.left, top: h.fromY - box.top } : { w, left: 72, top: 36 };
    };
    lift.current = () => { const h = hand.current; if (!h || h.on) return; h.on = true; wasHeld.current = true; navigator.vibrate?.(12); clear(); wiggle = wiggleWithSpeed(); setHeldAs({ id: h.id, row: rowOf(h) }); frame = requestAnimationFrame(follow); };
    const move = (e: globalThis.PointerEvent) => {
      const h = hand.current;
      if (!h) return;
      h.x = e.clientX; h.y = e.clientY;
      if (h.on) { aim(); return; }
      if (Math.hypot(h.x - h.fromX, h.y - h.fromY) < 9) return;
      // A finger that moves first is scrolling. A mouse is dragging.
      if (h.mouse) lift.current(); else drop();
    };
    const drop = () => {
      const h = hand.current;
      if (!h) return;
      window.clearTimeout(h.timer); cancelAnimationFrame(frame); h.el.removeEventListener('touchmove', still); hand.current = null;
      if (h.on) { window.setTimeout(() => { wasHeld.current = false; }, 80); setHeldAs(null); }
    };
    const end = (e: Event) => {
      const h = hand.current, { preview: next, change: keep } = latest.current;
      drop();
      if (h?.on && next && e.type === 'pointerup') keep(next, h.id);
      show(null);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return () => { drop(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
  }, [canDrag, clear, still]);

  const shown = preview ?? list, over = heldId && preview?.find((r) => r.id === heldId)?.tier;
  const loose = onChange ? 'select-none [-webkit-touch-callout:none]' : '', faded = (id: string) => heldId === id ? 'rounded-md opacity-40 outline-dashed outline-2 outline-offset-2 outline-primary' : '';
  /** The others wiggle while one is in hand, not all in step. */
  const wiggles = (id: string) => heldId && heldId !== id ? 'photo-wiggle' : '', late = (id: string) => heldId ? { animationDelay: `${(stops.findIndex((s) => s.id === id) % 5) * -70}ms` } : undefined;
  const cup = ({ id }: Ranked) => {
    const stop = byId.get(id)!, inside = <><ShopPicture url={photoOf(id)} className="aspect-square w-full" /><span className="mt-1 line-clamp-2 text-xs font-semibold leading-tight">{stop.name}</span></>;
    return <li key={id} data-shop={id} className={`w-16 ${faded(id)}`}>{onChange ? <button type="button" className={`block w-full text-center ${loose} ${wiggles(id)}`} style={late(id)} aria-label={`Rank ${stop.name}`} onPointerDown={grab(id)} onContextMenu={(e) => e.preventDefault()} onClick={look(id)}>{inside}</button> : <button type="button" className="block w-full text-center" aria-label={`Open ${stop.name}`} onClick={look(id)}>{inside}</button>}</li>;
  };
  const words = ({ id, tier }: Ranked, i: number) => { const stop = byId.get(id)!; return <><span className="look-heading w-8 shrink-0 text-center text-title tabular-nums">{i + 1}</span><ShopPicture url={photoOf(id)} className="size-14" />
      <span className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{stop.name}</span><span className="block text-small text-muted-foreground">{suburbOf(stop.address)}</span></span>
      <span aria-hidden={!!onChange} className={`look-heading grid size-8 shrink-0 place-items-center rounded-sm ${TIER_LOOK[tier]}`}>{tier}</span></>; };
  const line = (r: Ranked, i: number) => {
    const { id, tier } = r, stop = byId.get(id)!, inside = words(r, i);
    return <li key={id} data-shop={id} className={`border-b border-border ${faded(id)}`}>{onChange ? <button type="button" className={`flex w-full items-center gap-3 py-2 text-left ${loose} ${wiggles(id)}`} style={late(id)} aria-label={`Rank ${stop.name}, number ${i + 1}, in ${tier}`} onPointerDown={grab(id)} onContextMenu={(e) => e.preventDefault()} onClick={look(id)}>{inside}</button> : <button type="button" className="flex w-full items-center gap-3 py-2 text-left" aria-label={`Open ${stop.name}, number ${i + 1}, in ${tier}`} onClick={look(id)}>{inside}</button>}</li>;
  };
  const lifted = heldId ? byId.get(heldId) : undefined, liftedAt = shown.findIndex((r) => r.id === heldId);

  return <FullPage title="The ranking" onBack={onBack} note={node}
    action={list.length > 0 && <button type="button" className="grid size-11 place-items-center rounded-full border border-border bg-card" disabled={!!busy} aria-label="Share ranking" onClick={() => void share()}>{busy === 'share' ? <Loader2 size={19} className="animate-spin" aria-hidden /> : <Share2 size={19} aria-hidden />}</button>}
    footer={onChange && waiting.length > 0 && <div role="group" aria-label="Not ranked yet" className="flex items-center gap-2">
      {waiting.slice(0, 3).map((s) => <button key={s.id} type="button" className={`size-12 shrink-0 ${loose} ${heldId === s.id ? 'opacity-40' : wiggles(s.id)}`} style={late(s.id)} aria-label={`Rank ${s.name}`} onPointerDown={grab(s.id)} onContextMenu={(e) => e.preventDefault()} onClick={tap(() => { clear(); setQuick([s.id]); })}><ShopPicture url={photoOf(s.id)} className="size-12" /></button>)}
      <span className="min-w-0 flex-1 text-small font-semibold leading-tight">{waiting.length} to rank</span>
      <button type="button" className="btn-primary min-h-12 shrink-0 px-5" onClick={() => { clear(); setQuick(waiting.map((s) => s.id)); }}>Rank now</button></div>}>
    {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
    <SegmentedControl tone="brand" className="mt-3 w-full auto-cols-fr" ariaLabel="How to show the ranking" value={view} onChange={setView} options={[{ value: 'tiers', label: 'S A B C D' }, { value: 'numbers', label: '1 2 3' }]} />
    {onChange ? list.length + waiting.length > 0 && <p className="mt-2 flex items-center gap-1.5 text-small text-muted-foreground"><Move size={15} className="shrink-0" aria-hidden />Hold a shop to drag it. Tap it for photos and comments.</p>
      : <p className="mt-2 text-small text-muted-foreground">Ranked by {host}.</p>}
    {view === 'tiers' ? <ul ref={(el) => { root.current = el; }} className="mt-3 grid gap-1.5" aria-label="Ranking">{TIERS.map((t) => { const here = shown.filter((r) => r.tier === t); return <li key={t} data-tier={t} className={`grid min-h-12 grid-cols-[3rem_minmax(0,1fr)] overflow-hidden rounded-md border bg-card ${over === t ? 'border-primary ring-2 ring-primary' : 'border-border'}`}>
        <span className={`look-heading grid place-items-center text-title ${TIER_LOOK[t]}`}>{t}</span>
        {here.length > 0 && <ul aria-label={`In ${t}`} className="flex flex-wrap gap-2 p-2">{here.map(cup)}</ul>}</li>; })}</ul>
      : shown.length ? <ol ref={(el) => { root.current = el; }} className="mt-2" aria-label="Ranking">{shown.map(line)}</ol> : <p className="mt-6 text-center text-small text-muted-foreground">Nothing ranked yet.</p>}
    {onChange && toName.count > 0 && <ToName {...toName} onClick={onName} />}
    {onChange && !list.length && !waiting.length && !toName.count && <p className="mt-4 text-center text-small text-muted-foreground">A shop can be ranked once a photo is from there.</p>}
    {onOff && <><button type="button" className="btn-ghost mt-6 w-full text-muted-foreground" disabled={!!busy} onClick={() => { setBusy('off'); void onOff().finally(() => setBusy(null)); }}>{busy === 'off' && <Loader2 size={16} className="animate-spin" aria-hidden />}Don't rank this album</button>
      <p className="text-center text-small text-muted-foreground">Your list is kept if you turn it back on.</p></>}

    {lifted && createPortal(<div ref={ghost} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[70]" style={hand.current ? { transform: `translate(${hand.current.x}px, ${hand.current.y}px)` } : undefined}>
      {held?.row ? <div className="absolute" style={{ width: held.row.w, left: -held.row.left, top: -held.row.top }}><div className="photo-lifted-card flex items-center gap-3 rounded-lg bg-card py-2 pr-2 shadow-3 ring-2 ring-primary">
        {liftedAt >= 0 ? words(shown[liftedAt], liftedAt) : <><span className="w-8 shrink-0" /><ShopPicture url={photoOf(lifted.id)} className="size-14" /><span className="font-semibold">{lifted.name}</span></>}</div></div>
      : <div className="size-20 -translate-x-1/2 -translate-y-[60%] "><div className="photo-lifted size-full overflow-hidden rounded-lg border-2 border-primary shadow-3"><ShopPicture url={photoOf(lifted.id)} className="size-full" /></div></div>}</div>, document.body)}
    {quick && onChange && <QuickRank ids={quick} stops={stops} list={list} photoOf={photoOf} onChange={onChange} onBack={() => setQuick(null)} onDone={() => setQuick(null)} />}
    <Dialog open={up && !!chosen} onOpenChange={(o) => { if (!o) setUp(false); }}>
      <DialogContent>{chosen && <ShopWindow key={chosen.id} stop={chosen} shots={shotsOf(chosen.id)} link={link} picture={photoOf(chosen.id)} grewFrom={from.current} place={now ? `Number ${spot + 1} of ${list.length}` : ''} onComments={onComments}
        menu={onChange && <MoreMenu label={`More for ${chosen.name}`} title={chosen.name} about={now ? `Number ${spot + 1} of ${list.length}, in ${now}` : 'Not ranked yet'} actions={[
          ...(spot > 0 ? [{ label: 'Move up one', icon: ArrowUp, onChoose: () => change(moveOne(list, chosen.id, -1), chosen.id) }] : []),
          ...(spot >= 0 && spot < list.length - 1 ? [{ label: 'Move down one', icon: ArrowDown, onChoose: () => change(moveOne(list, chosen.id, 1), chosen.id) }] : []),
          ...(chosen.can_remove ? [{ label: 'Wrong shop? Change it', icon: Pencil, onChoose: () => { setUp(false); onWrong(chosen); } }] : []),
          { label: 'Take off the ranking', icon: X, onChoose: () => { setUp(false); change(takeOut(list, chosen.id), chosen.id); } },
          ...(chosen.can_remove ? [{ label: 'Remove from this album', icon: Trash2, danger: true, onChoose: () => { setUp(false); onRemove(chosen); } }] : [])]} />}>
        {onChange && <TierButtons compact value={now} name={chosen.name} onChoose={(t) => change(putIn(list, chosen.id, t), chosen.id)} />}
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}</ShopWindow>}</DialogContent>
    </Dialog>
  </FullPage>;
}
