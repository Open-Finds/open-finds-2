import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { quokkaArt } from '../lib/looks';
import { saveSeenTips } from '../lib/supabase';
import { keepSeenTips, seenTips, TIPS, TIPS_OFF, type Tip, type TipPage } from '../lib/tips';
import { useLook } from './ThemeProvider';

const PAD = 6;
const GAP = 12;
const MARGIN = 16;
/** The phone menu's height: a button behind it is not really on screen. */
const MENU = 110;
/** A page slides in first. */
const SETTLE_MS = 900;
const CHANGE_MS = 350;

/** Anything open over the page, or Home's quokka still climbing to its place: the tip waits. */
const BUSY = '[role="dialog"]:not([data-quokka-tip]),[role="alertdialog"],[role="menu"],[role="listbox"],.quokka-climber';

/** The button a tip is about, if it can be seen (phones and computers have different menus, one of them hidden). */
function findTarget(id: string): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-tip="${id}"]`)).find((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  }) ?? null;
}

const typing = () => !!document.activeElement?.matches('input:not([type=range]),textarea,select');
const isFixed = (el: HTMLElement) => !!el.closest('nav,.ux-action-bar');

type Box = { top: number; left: number; right: number; bottom: number };

/**
 * The quokka points at a button and says what it does. See lib/tips for the words and when each one shows.
 * It never changes the page, and never clears a plan being made.
 */
export function QuokkaTips({ user, page, paused = false, replayPage = null, onReplayed }: {
  user: { id: string; user_metadata?: Record<string, unknown> };
  /** The page on screen, or null for one without tips. */
  page: TipPage | null;
  paused?: boolean;
  /** Settings → Show me: that page's tips again, seen or not. */
  replayPage?: TipPage | null;
  /** The replay is over: gone through, skipped, or they went to another page. */
  onReplayed?: () => void;
}) {
  const { look } = useLook();
  const [tips, setTips] = useState<Tip[] | null>(null);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [spot, setSpot] = useState<{ top: number; left: number; width: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const seen = useRef(new Set<string>());
  /** Where the page was before a tip scrolled it. */
  const cameFrom = useRef<number | null>(null);
  const tip = tips?.[index];
  /** The tip that waits for them to use the menu: the menu is lit and works, the rest of the page doesn't. */
  const trying = !!tip?.tryIt && window.innerWidth < 1024;

  const userId = user.id;
  const replay = replayPage !== null && replayPage === page;
  const finished = useRef(onReplayed);
  finished.current = onReplayed;
  useEffect(() => { if (replayPage && replayPage !== page) finished.current?.(); }, [replayPage, page]);
  useEffect(() => { seen.current = seenTips(user); }, [user]);

  // Looks for something to say whenever the page changes: a late button (Select, the first stops) has its tip then.
  useEffect(() => {
    setTips(null);
    cameFrom.current = null;
    if (!page || paused) return;
    const left = () => seen.current.has(TIPS_OFF) && !replay ? [] : TIPS[page].filter((t) => replay || !seen.current.has(t.id));
    if (!left().length) return;
    let timer = 0;
    const check = () => {
      timer = 0;
      const busy = !!document.querySelector(BUSY) || typing();
      const ready = busy ? [] : left().filter(({ id }) => { const el = findTarget(id); return el && (replay || !el.hasAttribute('data-tip-wait')); });
      setTips((now) => busy ? null : now ?? (ready.length ? ready : null));
    };
    const soon = (ms: number) => { if (!timer) timer = window.setTimeout(check, ms); };
    const changed = () => soon(CHANGE_MS);
    soon(SETTLE_MS);
    const watch = new MutationObserver(changed);
    watch.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('focusout', changed);
    return () => { window.clearTimeout(timer); watch.disconnect(); window.removeEventListener('focusout', changed); };
  }, [page, paused, replay, userId]);

  // Each new set starts from its first tip.
  useEffect(() => { if (!tips) setIndex(0); }, [tips]);

  const tipId = tip?.id;
  // Follows its button, through scrolling and the page settling. The button going away ends the tip, unseen.
  useEffect(() => {
    if (!tipId) { setBox(null); return; }
    const el = findTarget(tipId);
    if (el && !isFixed(el)) {
      const r = el.getBoundingClientRect();
      const floor = Math.min(window.innerHeight - MENU, document.querySelector('.ux-action-bar')?.getBoundingClientRect().top ?? Infinity);
      if (r.top < MARGIN || r.bottom > floor) {
        cameFrom.current ??= window.scrollY;
        el.scrollIntoView?.({ block: 'center' });
      }
    }
    const measure = () => {
      const now = findTarget(tipId);
      if (!now) { setTips(null); return; }
      const { top, left, right, bottom } = now.getBoundingClientRect();
      setBox((old) => old && old.top === top && old.left === left && old.right === right && old.bottom === bottom ? old : { top, left, right, bottom });
    };
    measure();
    const timer = window.setInterval(measure, 120);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => { window.clearInterval(timer); window.removeEventListener('scroll', measure, true); window.removeEventListener('resize', measure); };
  }, [tipId]);

  // Below the button if it fits, or above; beside the tall menu on a computer.
  useLayoutEffect(() => {
    if (!box) { setSpot(null); return; }
    const { innerWidth: vw, innerHeight: vh } = window;
    const width = Math.min(340, vw - MARGIN * 2);
    const height = card.current?.offsetHeight ?? 170;
    if (box.bottom - box.top > vh * 0.35 && box.right + PAD + GAP + width < vw) {
      setSpot({ top: Math.max(MARGIN, Math.min(box.top, vh - height - MARGIN)), left: box.right + PAD + GAP, width });
      return;
    }
    const below = box.bottom + PAD + GAP;
    const top = below + height <= vh - MARGIN ? below : Math.max(MARGIN, box.top - PAD - GAP - height);
    const left = Math.min(Math.max(MARGIN, (box.left + box.right) / 2 - width / 2), vw - width - MARGIN);
    setSpot({ top, left, width });
  }, [box, tipId]);

  const shown = !!spot;
  useEffect(() => { if (shown) (trying ? card : next).current?.focus({ preventScroll: true }); }, [shown, tipId, trying]);

  const keep = useCallback((ids: string[]) => {
    seen.current = new Set([...seen.current, ...ids]);
    keepSeenTips(userId, seen.current);
  }, [userId]);
  const close = useCallback((ids: string[]) => {
    keep(ids);
    setTips(null);
    // An event opens at its name, not at the Share button near the end.
    if (page === 'event' && cameFrom.current !== null) window.scrollTo({ top: cameFrom.current });
    cameFrom.current = null;
    // Once per page, not once per tip. If it can't be reached, this phone still remembers.
    void saveSeenTips([...seen.current]).catch(() => {});
    if (replay) finished.current?.();
  }, [keep, page, replay]);
  const skip = useCallback(() => { if (page) close(TIPS[page].map((t) => t.id)); }, [close, page]);

  // They swiped or tapped to another page: that was the tip done.
  const tried = useRef<(() => void) | null>(null);
  tried.current = trying && shown && tip ? () => {
    keep([tip.id]);
    void saveSeenTips([...seen.current]).catch(() => {});
  } : null;
  useEffect(() => () => tried.current?.(), [page]);

  // Escape, and the phone's Back button, which sends one (lib/back). First in line, so nothing under the tip closes too.
  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); skip(); }
      if (e.key !== 'Tab' || trying) return;
      const buttons = Array.from(card.current?.querySelectorAll('button') ?? []);
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [shown, skip, trying]);

  if (!tips || !tip || !box) return null;
  const last = index === tips.length - 1;
  const left = Math.max(2, box.left - PAD);
  const top = Math.max(2, box.top - PAD);
  return (
    <div data-quokka-tip data-state="open" className={`fixed inset-0 ${trying ? 'z-[64]' : 'z-[70]'}`} role="dialog" aria-modal={!trying} aria-labelledby="quokka-tip">
      {trying ? <div aria-hidden className="fixed inset-0 bg-scrim/60" /> : <div aria-hidden className="pointer-events-none fixed rounded-lg outline outline-2 outline-ring"
        style={{
          top, left,
          width: Math.min(window.innerWidth - 2, box.right + PAD) - left,
          height: Math.min(window.innerHeight - 2, box.bottom + PAD) - top,
          boxShadow: '0 0 0 9999px hsl(var(--scrim) / 0.6)',
        }} />}
      <div ref={card} tabIndex={-1} className="fixed outline-none rounded-lg border border-border bg-card p-4 shadow-3"
        style={spot ?? { visibility: 'hidden', width: Math.min(340, window.innerWidth - MARGIN * 2) }}>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <img key={tip.id} src={quokkaArt(look.id, 'wave')} alt="" width="262" height="360" className="quokka-pop h-24 w-auto" />
          <div>
            {tips.length > 1 && <p className="text-small tabular-nums text-muted-foreground">{index + 1} of {tips.length}</p>}
            <p id="quokka-tip" className="text-body text-foreground">{window.innerWidth >= 1024 && tip.wide ? tip.wide : tip.text}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          {replay ? <span /> : <button type="button" className="min-h-11 text-left text-small text-muted-foreground underline underline-offset-2" onClick={() => close([TIPS_OFF])}>Turn off all tips</button>}
          <div className="flex shrink-0 gap-1">
            {(!last || trying) && <button type="button" className="btn-ghost btn-sm min-h-11" onClick={skip}>Skip</button>}
            {!trying && <button ref={next} type="button" className="btn-primary btn-sm min-h-11"
              onClick={() => { if (last) close([tip.id]); else { keep([tip.id]); setIndex(index + 1); } }}>{last ? 'Got it' : 'Next'}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
