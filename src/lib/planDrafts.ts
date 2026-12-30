import { NO_DATE } from './noDate';
import { addDays } from './planDays';
import { localDate, NO_PLACE, restoreDraft, type PlannerDraft } from './planner';
import { allDays, stopTotal } from './trip';

/**
 * Plans somebody started and did not finish (founder, 30 Dec 2026: "I accidentally quit"). Each is its own draft, kept on this phone
 * only, for one account, and shown on Plans on the date picked for it. One with a date goes when its day has passed; one without,
 * 30 days after it was last changed.
 */
const UNDATED_MS = 30 * 24 * 60 * 60 * 1000;
const keyOf = (owner: string) => `unsaved:plan-drafts:${owner}`;
/** Before 30 Dec 2026 there was room for one, under this key. */
const oldKeyOf = (owner: string) => `unsaved:planner:${owner}`;

export type KeptDraft = PlannerDraft & { draftId: string };
/** What Plans shows of one. */
export type DraftCard = { draft: true; id: string; title: string; date: string; dates: string[]; places: number };

export const newDraftId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
/** NO_DATE when none was picked. */
export const draftDate = (d: PlannerDraft) => d.details?.date || NO_DATE;

/** Worth keeping once a date is picked or places are added. Only opening Create plan, or tapping Plan on one place, is not. */
export function isWorthKeeping(d: PlannerDraft): boolean {
  const places = stopTotal(allDays(d));
  return places > 1 || !!d.pendingPlanId || (!!d.flow?.when && (!!d.flow.span || places > 0));
}

function isCurrent(d: PlannerDraft, now: Date): boolean {
  const date = draftDate(d);
  return date === NO_DATE ? now.getTime() - d.savedAt < UNDATED_MS : date >= localDate(now);
}

const parse = (raw: string | null): unknown => { try { return JSON.parse(raw ?? 'null'); } catch { return null; } };

export function readDrafts(owner: string, now = new Date()): KeptDraft[] {
  try {
    const list = parse(localStorage.getItem(keyOf(owner)));
    const drafts = (Array.isArray(list) ? list : []).map(restoreDraft).filter((d): d is KeptDraft => !!d && typeof d.draftId === 'string');
    const old = localStorage.getItem(oldKeyOf(owner));
    if (old !== null) {
      const d = restoreDraft(parse(old));
      // One with places opens on them, whatever it had been asked by then.
      if (d && stopTotal(allDays(d))) drafts.push({ ...d, flow: { ...d.flow, span: true, when: true }, draftId: newDraftId() });
      else if (d && isWorthKeeping(d)) drafts.push({ ...d, draftId: newDraftId() });
      localStorage.setItem(keyOf(owner), JSON.stringify(drafts));
      localStorage.removeItem(oldKeyOf(owner));
    }
    return drafts.filter((d) => isCurrent(d, now));
  } catch { return []; /* private mode */ }
}

function write(owner: string, drafts: KeptDraft[]): boolean {
  try {
    if (drafts.length) localStorage.setItem(keyOf(owner), JSON.stringify(drafts));
    else localStorage.removeItem(keyOf(owner));
    return true;
  } catch { return false; }
}

/** False when the phone could not store it, so nothing says it was kept. */
export const keepDraft = (owner: string, draft: KeptDraft): boolean =>
  write(owner, [...readDrafts(owner).filter((d) => d.draftId !== draft.draftId), draft]);

export function dropDraft(owner: string, id: string): void {
  const drafts = readDrafts(owner);
  if (drafts.some((d) => d.draftId === id)) write(owner, drafts.filter((d) => d.draftId !== id));
}

/** Places typed in or found on the map may be someone's home. */
export function hasOwnPlace(d: PlannerDraft): boolean {
  const days = allDays(d);
  return days.some((x) => x.stops.some((s) => s.addedFrom === 'own' && s.name !== NO_PLACE)) || (!!d.flow?.ways?.includes('own') && !stopTotal(days));
}

/** The name a plan gets when none is typed. */
export function suggestedName(d: PlannerDraft): string {
  const days = allDays(d), stops = d.stops;
  if (days.length > 1) return `${days.length}-day trip`;
  if (hasOwnPlace(d) && !stops.some((s) => s.source !== 'external')) return stops[0] ? `Plan at ${stops[0].name}` : 'My plan';
  return stops[0] ? `Out with ${stops[0].name}` : 'A little adventure';
}

export function draftCard(d: KeptDraft): DraftCard {
  const date = draftDate(d), days = allDays(d);
  return { draft: true, id: d.draftId, title: d.details?.name.trim() || suggestedName(d), date, places: stopTotal(days),
    dates: date === NO_DATE ? [] : days.map((_, i) => addDays(date, i)) };
}

export const placesSoFar = (n: number) => (n ? `${n} ${n === 1 ? 'place' : 'places'} so far` : 'No places yet');
