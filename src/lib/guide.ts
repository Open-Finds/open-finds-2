/**
 * "How the app works", at the top of Settings: every function, one short sentence each. All the words are here so they
 * are easy to find and change. The pop-up tips that used to point at buttons are gone (founder, 22 Dec 2026).
 */
export type GuidePage = 'home' | 'venues' | 'quickfind' | 'planner' | 'events' | 'friends' | 'settings';

/** `page`: where its Open button goes. An event page needs an event, so it has none. */
export const GUIDE: { title: string; page?: GuidePage; lines: [name: string, what: string][] }[] = [
  { title: 'Discover', page: 'home', lines: [
    ["I'm free", 'Pick a day, and friends can say they are keen to catch up.'],
    ['Circles at the top', 'Friends who are free soon; tap one to answer or make a plan.'],
    ['Photo review', 'Share photos, stars and a few words about one place.'],
    ['Album', 'Share a day out: photos, short videos and places.'],
    ['Buttons over the feed', 'Show only free days, reviews, albums, saves or open events.'],
    ['Person with a plus', 'Add friends and answer requests.'],
    ["A friend's plan", 'Open it to see where they are going, and ask to join.'],
    ['Heart and speech bubble', "Like a friend's post, or comment on it."],
    ['Save and Plan It', "Keep a friend's place, or plan a visit."],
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
    ['Search', 'Type a suburb, a tag like matcha, or a venue name.'],
    ['Categories', 'Tap one to see new places of that kind nearby.'],
    ['Swipe right, or Save', 'Add the place to your saved venues.'],
    ['Swipe left, or Skip', 'See the next place.'],
    ['Undo', 'Go back to the last place, and take back its save.'],
    ['Tap a place', 'Open its page for directions, sharing and planning.'],
  ] },
  { title: 'Create plans', page: 'planner', lines: [
    ['Surprise me', 'Pick how many of each, and the app chooses from your saved places.'],
    ['My saved places', 'Search, sort or filter your saved venues, and add several at once.'],
    ['Search on Maps', "Find any place or address, like a friend's house; no saved venues needed."],
    ['Find more places', "Search for somewhere you haven't saved."],
    ['Dots on a stop', 'Drag them to change the order.'],
    ['Edit time', "Tap it on a stop's photo to set when you'll be there."],
    ['Decide later', 'Create the plan now and pick the date later.'],
  ] },
  { title: 'Calendar', page: 'events', lines: [
    ['Month name', 'Tap it to switch between one week and the whole month.'],
    ['A day', "Tap it to bring that day's events to the top, or start one."],
    ['Colours', 'Orange you host, purple you are invited to, blue is a trip.'],
    ['Three dots on an event', 'Share it, add it to another calendar, change its colour or cancel it.'],
    ['Add all to my calendar', 'One file with every upcoming event.'],
    ['New', 'Start a plan.'],
  ] },
  { title: 'Memories', page: 'friends', lines: [
    ['Save a memory', 'An album of photos, short videos and places you went.'],
    ['Who was there?', 'Add friends to an album, and they can add to it too.'],
    ['Press and hold an album', 'Hide it from friends, delete it, or leave it.'],
    ['Squares in an album', 'Show its photos 2 or 3 across.'],
    ['An open photo', 'Swipe for the next one, and comment on that photo.'],
    ['Show to all my friends', 'Off, only the people in the album see it.'],
    ['Save all and Plan this', 'Keep the places in an album, or plan the same day out.'],
  ] },
  { title: 'Event page', lines: [
    ['Pencil', 'Change the date and time.'],
    ['Co-host', 'Let up to five friends help run it.'],
    ['Days of a trip', 'Swipe, or tap a day, to see the next one.'],
    ['Private event', 'Only people you invite, or give the password to, can see it.'],
    ['Show friends in Discover', 'Friends see the day and places of a public plan, and can ask to join.'],
    ['Invite friends', 'Invite people who use the app.'],
    ['Share your plan', 'Send a link; friends can RSVP without the app.'],
  ] },
];
