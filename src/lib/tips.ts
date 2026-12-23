/**
 * The quokka's tips (founder, 17 Dec 2026): hidden or easily missed features, one short sentence each, shown once
 * per account the first time the button they point at is on screen. Every function, one sentence each, is in GUIDE,
 * which opens from the top of Settings. All the words are here so they are easy to find and change.
 *
 * A tip points at `data-tip="<id>"`. A button that isn't on screen (nothing saved yet, no stops yet) keeps its tip
 * for later, so "pick up to six" comes after tapping Select. `data-tip-wait` on the button holds its tip back.
 */
export type TipPage = 'home' | 'venues' | 'quickfind' | 'planner' | 'events' | 'friends' | 'event' | 'settings';
export type Tip = {
  id: string;
  text: string;
};

export const TIPS: Record<TipPage, Tip[]> = {
  // Home's own quokka says "Tap me for tips!" instead (founder, 22 Dec 2026).
  home: [],
  venues: [
    { id: 'save-venues', text: "Paste a link and I'll help fill in the details." },
    { id: 'select', text: 'Choose several places, then turn them into one plan.' },
    { id: 'add-to-plan', text: 'Pick up to six for one day, then tap here for a new or upcoming plan.' },
    { id: 'collections', text: 'Group places, like date nights or a trip.' },
    { id: 'share-collection', text: 'Share this collection, and friends can add places to it too.' },
  ],
  quickfind: [
    { id: 'categories', text: 'Tap a category for a saved spot and a new one nearby.' },
  ],
  planner: [
    { id: 'random', text: "Pick how many of each, and I'll choose from your saved places." },
    { id: 'saved', text: 'Choose the places yourself.' },
    { id: 'own', text: "Type any address, like a friend's house. No saved venues needed." },
    { id: 'reorder', text: 'Drag the dots to change the order.' },
  ],
  events: [
    { id: 'month', text: 'Tap the month name to see the whole month.' },
  ],
  friends: [
    { id: 'friends', text: "Add friends here, then save or plan the places they've been." },
  ],
  event: [
    { id: 'share', text: 'Share the link, and friends can RSVP without the app.' },
  ],
  settings: [],
};

/** `page`: where Show me goes. An event page needs an event, and Home has nothing to point at, so they have none. */
export const GUIDE: { title: string; page?: TipPage; lines: [name: string, what: string][] }[] = [
  { title: 'Home', lines: [
    ['Quokka', 'Tap it for a tip.'],
    ['Menu', 'Swipe or tap to swap pages; tap the page you are on to go back to its start.'],
    ['Bell', 'Your notifications and finished saves.'],
    ['Your picture', 'Change your photo.'],
    ['Turned real', "How many of your saved places you've visited."],
  ] },
  { title: 'Saved', page: 'venues', lines: [
    ['Save Venues', 'Paste a link, pick screenshots, or type a place in.'],
    ['Search and filter', 'Find places by suburb, tag, type or dietary need.'],
    ['List button beside the filter', 'Choose several places and add them to one plan.'],
    ['Collections', 'Group places, like date nights or a trip.'],
    ['Share, in a collection', 'Add friends, and everyone in it can add places.'],
    ['Plan from this collection', 'Open a collection to plan with only its places.'],
    ['Mark visited', 'Open a place to tick it off.'],
  ] },
  { title: 'Quick Find', page: 'quickfind', lines: [
    ['Where', 'Use your location, or type a suburb or postcode.'],
    ['Categories', 'Tap one for a saved spot and a new one nearby.'],
    ['Another', 'See a different place.'],
    ['Plan it', 'Start a plan with that place.'],
  ] },
  { title: 'Create plans', page: 'planner', lines: [
    ['Randomise', 'Pick how many of each, and the app chooses from your saved places.'],
    ['Saved venues', 'Choose the places yourself.'],
    ['Own place', "Type any address, like a friend's house; no saved venues needed."],
    ['Find more places', "Search for somewhere you haven't saved."],
    ['Dots beside a stop', 'Drag them to change the order.'],
    ['Decide later', 'Create the plan now and pick the date later.'],
  ] },
  { title: 'Calendar', page: 'events', lines: [
    ['Month name', 'Tap it to switch between one week and the whole month.'],
    ['A day', "Tap it to see what's on."],
    ['New', 'Start a plan.'],
  ] },
  { title: 'Discover', page: 'friends', lines: [
    ['Person with a plus', 'Add friends and answer requests.'],
    ['Save a memory', 'An album of photos, short videos and places you went.'],
    ['Who was there?', 'Add friends to an album, and they can add to it too.'],
    ['My memories', 'Every album you made or were added to.'],
    ['Press and hold an album', 'Hide it from friends, delete it, or leave it.'],
    ['Squares in an album', 'Show its photos 2 or 3 across.'],
    ['An open photo', 'Swipe for the next one, and comment on that photo.'],
    ['Show to all my friends', 'Off, only the people in the album see it.'],
    ['Save all and Plan this', 'Keep the places in an album, or plan the same day out.'],
    ["A friend's plan", 'Open it to see where they are going, and ask to join.'],
    ['Heart and speech bubble', "Like a friend's post, or comment on it."],
    ['Save and Plan It', "Keep a friend's place, or plan a visit."],
  ] },
  { title: 'Event page', lines: [
    ['Pencil', 'Change the date and time.'],
    ['Co-host', 'Let up to five friends help run it.'],
    ['Private event', 'Only people you invite, or give the password to, can see it.'],
    ['Show friends in Discover', 'Friends see the day and places of a public plan, and can ask to join.'],
    ['Invite friends', 'Invite people who use the app.'],
    ['Share your plan', 'Send a link; friends can RSVP without the app.'],
  ] },
];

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
  'let Randomise pick a night out from your saved places',
  "add a friend's house to a plan by typing the address",
  'make a plan now and pick the date later',
  'share a plan with friends who don\'t have the app',
  'have up to five friends co-host your event',
  'tap the page you are on to go back to its start',
  'tap the month name in Calendar to see the whole month',
  'use Quick Find for one saved spot and one new place nearby',
  "save or plan a place straight from a friend's post",
  "ask to join a friend's public plan",
  'let friends add their own photos to your album',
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
