import type { SharedVenueProgress } from './aiSave';

/**
 * What AI Save is doing, in plain words, one step after the other (founder, 28 Dec 2026). A step is ticked only when what it
 * waits for has really arrived, never on a timer. A step that isn't needed (a Google Maps link has no caption) is left out.
 */
export type AiSaveStep = { id: 'open' | 'caption' | 'shots' | 'find' | 'confirm'; label: string; state: 'done' | 'now' | 'later' | 'stopped' };
type Part = Pick<AiSaveStep, 'id' | 'label'> & { done: boolean };

/** The first one that isn't done is the one being done; when AI Save has stopped, it is where it stopped. */
const inOrder = (parts: Part[], stopped: boolean): AiSaveStep[] => {
  const at = parts.findIndex((part) => !part.done);
  return parts.map(({ id, label }, i) => ({ id, label, state: at < 0 || i < at ? 'done' : i > at ? 'later' : stopped ? 'stopped' : 'now' }));
};
/** AI Save checks at most this many venues of one post (MAX_VENUES in aiSave). */
const MOST = 10;
/**
 * One step for the whole search, however long it takes (founder, 29 Dec 2026: no "Looking a bit harder"). The number is here
 * because this line is short: in the Google Maps one it took a second line, and the window grew while it searched.
 */
const finding = (venues: number) => venues > 1 ? `Finding ${Math.min(MOST, venues)} venues` : 'Finding the venue';
const CONFIRMING = 'Confirming on Google Maps';

export function linkSteps(progress: SharedVenueProgress, { mapsLink = false, stopped = false } = {}): AiSaveStep[] {
  const checked = !!(progress.verified || progress.rows || progress.branchRows), found = checked || !!progress.known?.length || progress.finding === 'done';
  const read = !!progress.identification?.metadata;
  return inOrder([
    // Also looks for the person's own save of the same post.
    { id: 'open', label: 'Opening the link', done: !!progress.checkedSaved },
    // The page could not be read but the search went on, with the words the phone sent: it did not run, so it isn't shown.
    ...(mapsLink || (!read && !!progress.candidates) ? [] : [{ id: 'caption' as const, label: 'Reading the caption', done: read }]),
    ...(mapsLink ? [] : [{ id: 'find' as const, label: finding(progress.candidates?.length ?? 0), done: found }]),
    { id: 'confirm', label: CONFIRMING, done: checked },
  ], stopped);
}

/** From screenshots: the AI reads them and finds the venues in one go. `venues`: how many, once it has answered. */
export function screenshotSteps({ venues, done = false, stopped = false }: { venues?: number; done?: boolean; stopped?: boolean }): AiSaveStep[] {
  return inOrder([
    { id: 'shots', label: 'Reading your screenshots', done: venues !== undefined },
    { id: 'find', label: finding(venues ?? 0), done: !!venues },
    { id: 'confirm', label: CONFIRMING, done },
  ], stopped);
}

/** Said under a venue whose name came from a picture: letters on a photo are easy to misread. */
export const PICTURE_NOTE = 'Read from a picture, so check the name.';
