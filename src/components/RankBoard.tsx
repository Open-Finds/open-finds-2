import { useEffect, useRef, useState, type MouseEvent as Click, type PointerEvent as Press, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Crown, Loader2, Share2 } from 'lucide-react';
import type { MemoryStop } from '../lib/supabase';
import { dropAt, dropIn, inTier, sameRanking, TIER_LOOK, TIERS, type Ranked, type Ranker, type Tier, type Who } from '../lib/ranking';
import type { useUndoNote } from '../lib/undoNote';
import { wiggleWithSpeed } from '../lib/wiggle';
import { Face } from './Face';
import { ShopPicture } from './ShopPicture';
import { SegmentedControl } from './ui/segmented-control';
import { VenueLabel } from './VenuePhotoCard';

export type RankView = 'tiers' | 'numbers';
/** How long a finger holds a shop before it comes loose, so scrolling never starts it. */
const HOLD = 260;
/** This close to the top or bottom, a dragged shop scrolls the page. */
const EDGE = 80;
/** People side by side that still fit on a phone, and numbers before "See all": fewer on a short phone, so the window fits. */
const ACROSS = 4, firstFew = () => Math.max(3, Math.min(5, Math.floor((window.innerHeight - 500) / 75)));
type Hand = { id: string; x: number; y: number; fromX: number; fromY: number; mouse: boolean; on: boolean; /** It has been away from the edges, so they scroll now. */ inside?: boolean; el: Element; timer?: number };

/**
 * The ranking on an album's page (founder, 25 Dec 2026): S to D, or 1, 2, 3, with a swipe between them. Everyone has their
 * own on the same list, side by side or one at a time. Only my own shops can be held and dragged.
 */
export function RankBoard({ tiers, numbers, view, onView, rankers, who, onWho, stops, waiting = [], photoOf, onChange, onOpen, onQuick, note, onShare, error, inWindow }: {
  /** Which lists there are. With both, a swipe or the tabs change them. */
  tiers: boolean; numbers: boolean; view: RankView; onView: (view: RankView) => void;
  /** Me first. */
  rankers: Ranker[]; who: Who; onWho: (who: Who) => void;
  stops: MemoryStop[]; /** With photos, and not on my list yet. */ waiting?: MemoryStop[]; photoOf: (id: string) => string | null;
  /** Mine, changed. Left out for someone who isn't in the album. */
  onChange?: (list: Ranked[]) => void;
  onOpen?: (id: string, from: DOMRect | null) => void;
  /** Rank these one at a time. */
  onQuick?: (ids: string[]) => void;
  note?: Pick<ReturnType<typeof useUndoNote>, 'say' | 'clear'>;
  /** A picture of one list to share. */
  onShare?: (list: Ranked[]) => Promise<void>;
  error?: string;
  /** In a window that has the name on it already. */
  inWindow?: boolean;
}) {
  const byId = new Map(stops.map((s) => [s.id, s])), nameOf = (id: string) => byId.get(id)?.name ?? '';
  const me = rankers.find((r) => r.me), mine = me?.list ?? [], group = rankers.length > 1;
  const all = group && who === 'all', one = all ? undefined : rankers.find((r) => r.id === who) ?? rankers[0], moves = !!onChange && !!me && (all || one === me);
  const [every, setEvery] = useState(false), [sharing, setSharing] = useState(false);
  /** Every change can be taken back. */
  const change = (next: Ranked[], id: string) => {
    if (sameRanking(next, mine)) return;
    const before = mine, at = next.findIndex((r) => r.id === id);
    onChange!(next); note?.say(view === 'tiers' ? `${nameOf(id)} is in ${next[at].tier}` : `${nameOf(id)} is number ${at + 1}`, () => onChange!(before));
  };

  /* ── Hold and drag ── */
  const root = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null), hand = useRef<Hand | null>(null);
  /** The tap that ends a hold must not open the shop. */
  const wasHeld = useRef(false);
  /** In one person's 1, 2, 3 the whole row is in hand: how wide it is, and where the finger has it. */
  const [held, setHeldAs] = useState<{ id: string; row: { w: number; left: number; top: number } | null } | null>(null);
  const heldId = held?.id ?? null;
  /** My list as it would be, if it were let go here. */
  const [preview, setPreview] = useState<Ranked[] | null>(null);
  const latest = useRef({ mine, view, all, preview, change, clear: note?.clear });
  latest.current = { mine, view, all, preview, change, clear: note?.clear };
  // While dragging, the page underneath stays still. On the shop itself: it is drawn again in another row, and a touch
  // keeps talking to the one it began on.
  const [still] = useState(() => (e: Event) => { if (hand.current?.on && e.cancelable) e.preventDefault(); });
  const lift = useRef(() => {});
  const grab = (id: string) => (e: Press<HTMLElement>) => {
    wasHeld.current = false;
    if (!moves || e.button || hand.current) return;
    const mouse = e.pointerType === 'mouse', el = e.target as Element;
    el.addEventListener('touchmove', still, { passive: false });
    hand.current = { id, x: e.clientX, y: e.clientY, fromX: e.clientX, fromY: e.clientY, mouse, on: false, el, timer: mouse ? undefined : window.setTimeout(() => lift.current(), HOLD) };
  };
  const tap = (act: (e: Click<HTMLElement>) => void) => (e: Click<HTMLElement>) => { if (wasHeld.current) { wasHeld.current = false; return; } note?.clear(); act(e); };
  const look = (id: string) => tap((e) => onOpen?.(id, e.currentTarget.querySelector('[data-picture]')?.getBoundingClientRect() ?? null));
  useEffect(() => {
    if (!moves) return;
    let frame = 0, wiggle = wiggleWithSpeed();
    const show = (next: Ranked[] | null) => { const was = latest.current.preview; if (next && was ? sameRanking(next, was) : next === was) return; latest.current.preview = next; setPreview(next); };
    const aim = () => {
      const h = hand.current!, el = root.current, page = el?.closest('.overflow-y-auto')?.getBoundingClientRect(), { mine: base } = latest.current;
      if (ghost.current) ghost.current.style.transform = `translate(${h.x}px, ${h.y}px)`;
      if (!el || !page) return;
      // Let go outside the ranking, or off the page: nothing changes.
      const box = el.getBoundingClientRect();
      if (h.y > Math.min(page.bottom, box.bottom + 12) || h.y < Math.max(page.top, box.top - 40)) { show(null); return; }
      const others = (from: Element) => Array.from(from.querySelectorAll<HTMLElement>('[data-shop]')).filter((s) => s.dataset.shop !== h.id);
      if (latest.current.view === 'numbers') {
        const rows = others(el), before = rows.find((s) => { const r = s.getBoundingClientRect(); return h.y < r.top + r.height / 2; });
        // Under the last one on show: before the first of those behind "See all".
        show(dropAt(base, h.id, before?.dataset.shop ?? base.filter((r) => r.id !== h.id)[rows.length]?.id ?? null)); return;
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
      if (latest.current.view !== 'numbers' || latest.current.all || !root.current) return null;
      const box = h.el.closest('[data-shop]')?.getBoundingClientRect(), w = root.current.getBoundingClientRect().width;
      // From the ones not ranked yet there is no row: it is held at its picture.
      return box ? { w: box.width, left: h.fromX - box.left, top: h.fromY - box.top } : { w, left: 72, top: 36 };
    };
    lift.current = () => { const h = hand.current; if (!h || h.on) return; h.on = true; wasHeld.current = true; navigator.vibrate?.(12); latest.current.clear?.(); wiggle = wiggleWithSpeed(); setHeldAs({ id: h.id, row: rowOf(h) }); frame = requestAnimationFrame(follow); };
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
  }, [moves, still]);

  /* ── A swipe to the other list ── */
  const both = tiers && numbers, swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = (x: number, y: number) => {
    const from = swipe.current;
    swipe.current = null;
    if (!from || hand.current?.on || Math.abs(x - from.x) < 56 || Math.abs(y - from.y) > Math.abs(x - from.x) * .6) return;
    onView(x < from.x ? 'numbers' : 'tiers');
  };

  const now = preview ?? mine, shown = rankers.map((r) => r.me ? { ...r, list: now } : r), alone = one?.me ? now : one?.list ?? [];
  const over = heldId && preview?.find((r) => r.id === heldId)?.tier;
  const loose = 'select-none [-webkit-touch-callout:none]', faded = (id: string, my: boolean) => my && heldId === id ? 'rounded-md opacity-40 outline-dashed outline-2 outline-offset-2 outline-primary' : '';
  /** My others wiggle while one is in hand, not all in step. */
  const wiggles = (id: string) => heldId && heldId !== id ? 'photo-wiggle' : '', late = (id: string) => heldId ? { animationDelay: `${(stops.findIndex((s) => s.id === id) % 5) * -70}ms` } : undefined;
  const holds = (id: string) => ({ onPointerDown: grab(id), onContextMenu: (e: Click) => e.preventDefault(), style: late(id) });
  const number = (i: number) => <span className="look-heading grid place-items-center text-title tabular-nums">{i ? i + 1 : <><Crown size={26} strokeWidth={2.5} className="text-info" aria-hidden /><span className="sr-only">1</span></>}</span>;
  const label = (person: string) => person === 'You' ? 'You' : person.trim().split(/\s+/)[0];

  const letters = () => <ul className="grid gap-1.5" aria-label="Ranking">{TIERS.map((t) => { const here = inTier(all ? shown : [{ ...one!, list: alone }], t); return <li key={t} data-tier={t} className={`grid min-h-14 grid-cols-[3rem_minmax(0,1fr)] overflow-hidden rounded-md border bg-card ${over === t ? 'border-primary ring-2 ring-primary' : 'border-border'}`}>
    <span className={`look-heading grid place-items-center text-title ${TIER_LOOK[t]}`}>{t}</span>
    {here.length > 0 && <ul aria-label={`In ${t}`} className="flex flex-wrap gap-x-3 gap-y-2 p-2">{here.map(({ id, by }) => {
      const my = moves && by.some((p) => p.me);
      return <li key={id} data-shop={my ? id : undefined} className={`w-10 ${faded(id, my)}`}><button type="button" className={`block w-full text-center ${my ? `${loose} ${wiggles(id)}` : ''}`} {...(my ? holds(id) : {})} onClick={look(id)}
        aria-label={`${nameOf(id)}, in ${t}${all ? ` for ${by.map((p) => p.me ? 'you' : p.name).join(' and ')}` : ''}`}>
        <span className="relative block"><ShopPicture url={photoOf(id)} className={`aspect-square w-full ${all && my ? 'ring-2 ring-ai' : ''}`} />
          {all && <span className="absolute -bottom-1 -right-1 flex -space-x-2">{by.slice(0, 3).map((p) => <Face key={p.id} name={p.me ? 'You' : p.name} className="size-6 border-2 border-card text-xs" />)}</span>}</span></button></li>;
    })}</ul>}</li>; })}</ul>;

  /** Everyone beside each other: me, then whoever has ranked something. */
  const across = all ? [...shown].sort((a, b) => Number(b.me) - Number(a.me) || Number(b.list.length > 0) - Number(a.list.length > 0)).slice(0, ACROSS) : [];
  const few = firstFew(), deep = Math.max(0, ...across.map((r) => r.list.length)), rows = every ? deep : Math.min(deep, few), columns = { gridTemplateColumns: `1.75rem repeat(${across.length}, minmax(0, 1fr))` };
  const table = () => <>
    <ol aria-label="Everyone's ranking">{Array.from({ length: rows }, (_, i) => <li key={i} className="grid items-start gap-2 border-b border-border py-1.5" style={columns}><span className="mt-2">{number(i)}</span>{across.map((p) => {
      const r = p.list[i], my = moves && p.me;
      if (!r) return <span key={p.id} className="block">{i === p.list.length && (my && waiting.length > 0 && onQuick
        ? <button type="button" className="grid h-12 w-full place-items-center rounded-md border-2 border-dashed border-ai text-xs font-semibold text-ai-soft-foreground" onClick={tap(() => onQuick(waiting.map((s) => s.id)))}>Yours next</button>
        : <span className="grid h-12 place-items-center rounded-md border-2 border-dashed border-border text-xs text-muted-foreground">Not yet</span>)}</span>;
      return <span key={p.id} data-shop={my ? r.id : undefined} className={`block min-w-0 ${faded(r.id, my)}`}><button type="button" className={`block w-full text-left ${my ? `${loose} ${wiggles(r.id)}` : ''}`} {...(my ? holds(r.id) : {})} onClick={look(r.id)} aria-label={`${p.me ? 'You' : p.name}, number ${i + 1}: ${nameOf(r.id)}`}>
        <span className="relative block"><ShopPicture url={photoOf(r.id)} className={`h-12 w-full ${p.me ? 'ring-2 ring-ai' : ''}`} /><Face name={p.me ? 'You' : p.name} className="absolute bottom-1 right-1 size-6 border-2 border-card text-xs" /></span>
        <span className="mt-1 block truncate text-xs font-semibold">{nameOf(r.id)}</span></button></span>;
    })}</li>)}</ol>
    {deep > few && <button type="button" className="btn-ghost min-h-11 w-full text-info" onClick={() => setEvery(!every)}>{every ? `Show the top ${few}` : `See all ${deep}`}</button>}
  </>;

  const words = ({ id, tier }: Ranked, i: number) => <><span className="w-8 shrink-0">{number(i)}</span><ShopPicture url={photoOf(id)} className="size-12" />
    <span className="min-w-0 flex-1"><VenueLabel name={nameOf(id)} /></span>{tiers && <span aria-hidden className={`look-heading grid size-8 shrink-0 place-items-center rounded-sm ${TIER_LOOK[tier]}`}>{tier}</span>}</>;
  const lines = () => <ol aria-label="Ranking">{alone.map((r, i) => <li key={r.id} data-shop={moves ? r.id : undefined} className={`border-b border-border last:border-0 ${faded(r.id, moves)}`}>
    <button type="button" className={`flex w-full items-center gap-3 py-1.5 text-left ${moves ? `${loose} ${wiggles(r.id)}` : ''}`} {...(moves ? holds(r.id) : {})} onClick={look(r.id)} aria-label={`${nameOf(r.id)}, number ${i + 1}`}>{words(r, i)}</button></li>)}</ol>;

  const lifted = heldId ? byId.get(heldId) : undefined, liftedAt = now.findIndex((r) => r.id === heldId), empty = all ? !deep : !alone.length;
  const share = async () => { setSharing(true); await onShare!((one ?? me ?? rankers[0]).list); setSharing(false); };
  const chip = (id: Who, text: ReactNode, name: string) => <button key={id} type="button" aria-pressed={all ? id === 'all' : one?.id === id} aria-label={name} onClick={() => onWho(id)}
    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 border-transparent bg-muted px-3 text-small font-semibold aria-pressed:border-ai aria-pressed:bg-ai-soft aria-pressed:text-ai-soft-foreground">{text}</button>;
  const hint = moves && !empty ? `Hold ${all ? 'yours' : 'one'} to move it.${both ? ' Swipe to switch.' : ''}` : both ? 'Swipe to switch.' : '';

  return <section aria-label="The ranking" className={inWindow ? '' : 'mt-5'}>
    <div className="flex items-center gap-2">
      {both ? <SegmentedControl className="min-w-0 flex-1 auto-cols-fr" ariaLabel="How to show the ranking" value={view} onChange={onView} options={[{ value: 'tiers', label: 'S A B C D' }, { value: 'numbers', label: '1 2 3' }]} /> : <h2 className={inWindow ? 'sr-only' : 'look-heading flex-1 text-heading'}>The ranking</h2>}
      {onShare && tiers && !!(one ?? me ?? rankers[0])?.list.length && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card text-info" disabled={sharing} aria-label="Share ranking" onClick={() => void share()}>{sharing ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Share2 size={18} aria-hidden />}</button>}
    </div>
    {group && <div role="group" aria-label="Whose ranking" className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">
      {chip('all', 'All', 'Everyone')}{rankers.map((r) => chip(r.id, <><Face name={r.me ? 'You' : r.name} className="size-7 text-xs" />{r.me ? 'You' : label(r.name)}</>, r.me ? 'You' : r.name))}</div>}
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
    <div className="touch-pan-y" onTouchStart={(e) => { swipe.current = both && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }} onTouchEnd={(e) => swiped(e.changedTouches[0].clientX, e.changedTouches[0].clientY)}>
      <div key={view} ref={root} className={`mt-2 min-h-14 ${both ? `animate-in fade-in-0 motion-reduce:animate-none ${view === 'numbers' ? 'slide-in-from-right-6' : 'slide-in-from-left-6'}` : ''}`}>
        {view === 'tiers' ? letters() : empty ? <p className="grid min-h-14 place-items-center text-center text-small text-muted-foreground">{one && !one.me ? `${label(one.name)} hasn't ranked anything yet.` : 'Nothing ranked yet.'}</p> : all ? table() : lines()}</div>
      {moves && waiting.length > 0 && <div role="group" aria-label="You haven't ranked these yet" className="mt-2 flex items-center gap-3 rounded-md border-2 border-dashed border-border p-2">
        <div className="min-w-0 flex-1"><p className="text-xs font-semibold">Not ranked yet</p>
          <div className="mt-1 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">{waiting.map((s) => <button key={s.id} type="button" className={`size-11 shrink-0 ${loose} ${heldId === s.id ? 'opacity-40' : wiggles(s.id)}`} {...holds(s.id)} aria-label={`Rank ${s.name}`} onClick={tap(() => onQuick?.([s.id]))}><ShopPicture url={photoOf(s.id)} className="size-11" /></button>)}</div></div>
        {onQuick && <button type="button" className="btn-primary btn-sm min-h-11 shrink-0" onClick={tap(() => onQuick(waiting.map((s) => s.id)))}>Rank now</button>}</div>}
    </div>
    {hint && <p className="mt-2 text-center text-small text-muted-foreground">{hint}</p>}

    {lifted && createPortal(<div ref={ghost} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[70]" style={hand.current ? { transform: `translate(${hand.current.x}px, ${hand.current.y}px)` } : undefined}>
      {held?.row ? <div className="absolute" style={{ width: held.row.w, left: -held.row.left, top: -held.row.top }}><div className="photo-lifted-card flex items-center gap-3 rounded-lg bg-card py-2 pr-2 shadow-3 ring-2 ring-primary">
        {liftedAt >= 0 ? words(now[liftedAt], liftedAt) : <><span className="w-8 shrink-0" /><ShopPicture url={photoOf(lifted.id)} className="size-14" /><span className="font-semibold">{lifted.name}</span></>}</div></div>
      : <div className="size-20 -translate-x-1/2 -translate-y-[60%]"><div className="photo-lifted size-full overflow-hidden rounded-lg border-2 border-primary shadow-3"><ShopPicture url={photoOf(lifted.id)} className="size-full" /></div></div>}</div>, document.body)}
  </section>;
}
