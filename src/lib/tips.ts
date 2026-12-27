/**
 * What the quokka says when it is tapped, on Home and while AI Save searches. The pop-up tips that pointed at buttons are
 * gone (founder, 22 Dec 2026); every function, one sentence each, is in lib/guide.ts, opened from the top of Settings.
 */

/** What the quokka says until it is tapped, on Home and while AI Save searches (founder, 22 Dec 2026). */
export const TAP_ME = 'Tap me for tips!';
/** Kept with the seen tips once Home's quokka has been tapped: it stops asking. */
export const TAPPED_QUOKKA = 'tap-quokka';

/** The quokka's speech-bubble tips, all mixed together, on Home and while AI Save searches. */
export const DID_YOU_KNOW = [
  'share screenshots from your gallery to AI Save',
  'type a place in yourself, with no link needed',
  'save up to 10 venues from one post',
  'find finished saves waiting under the bell',
  'group places into collections, like date nights or a trip',
  'let friends add places to a collection you share',
  'pick several saved venues and turn them into one plan',
  'let Surprise me pick a day out from your saved places',
  "add a friend's house to a plan by typing the address",
  'make a plan now and pick the date later',
  'share a plan with friends who don\'t have the app',
  'have up to five friends co-host your event',
  'tap the page you are on to go back to its start',
  'give an event its own colour in Plans',
  'tap the month name in Plans to see the whole month',
  'see places your friends saved in Discover, and search for matcha or pho',
  'see where your friends have been in Discover',
  'start an album from a plan that just ended',
  'share your month with friends as one picture',
  'let friends add their own photos to your album',
  'hold any tile on Home to move it, resize it or add your rankings',
].map((what) => `Did you know you can ${what}?`);

/** A new order each time. `after`: the tip just shown, so it never comes twice in a row. */
export function shuffledTips(after?: string): string[] {
  const tips = [...DID_YOU_KNOW];
  for (let i = tips.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tips[i], tips[j]] = [tips[j], tips[i]];
  }
  if (tips[0] === after) tips.push(tips.shift()!);
  return tips;
}

/** Kept with the seen tips when someone turns them all off. */
export const TIPS_OFF = 'off';

const key = (userId: string) => `quokka-tips:${userId}`;
const strings = (value: unknown) => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** Seen on this phone, or on another one signed in to the same account. */
export function seenTips(user: { id: string; user_metadata?: Record<string, unknown> }): Set<string> {
  let here: string[] = [];
  try { here = strings(JSON.parse(localStorage.getItem(key(user.id)) ?? '[]')); } catch { /* no storage */ }
  return new Set([...here, ...strings(user.user_metadata?.tips_seen)]);
}

export function keepSeenTips(userId: string, seen: Set<string>) {
  // Added to what is there: another phone or tab may have kept more.
  try { localStorage.setItem(key(userId), JSON.stringify([...new Set([...seenTips({ id: userId }), ...seen])])); } catch { /* no storage */ }
}
