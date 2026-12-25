/**
 * "How the app works", at the top of Settings: every function, one short sentence each. All the words are here so they
 * are easy to find and change. The pop-up tips that used to point at buttons are gone (founder, 22 Dec 2026).
 */
export type GuidePage = 'home' | 'venues' | 'quickfind' | 'planner' | 'events' | 'friends' | 'settings';

/** `page`: where its Open button goes. An event page needs an event, so it has none. */
export const GUIDE: { title: string; page?: GuidePage; lines: [name: string, what: string][] }[] = [
  { title: 'Home', page: 'home', lines: [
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
  { title: 'Albums', page: 'friends', lines: [
    ['Person with a plus', 'Add friends and answer requests.'],
    ['With mates', 'Every album you made or were added to, newest first.'],
    ['Purple label', 'New photos from mates since you last looked.'],
    ['Album ready', 'A plan that just ended, with its places and friends already in.'],
    ['Black plus', 'Start an album of photos, short videos and places you went.'],
    ['Who was there?', 'Add friends to an album, and they can add to it too.'],
    ['An open album', 'Its photos come first, then a box each for the ranking, the places and the comments.'],
    ['Add photos', 'Tap a photo to crop it before it goes in, by dragging, pinching or choosing a shape.'],
    ['All photos', "Tap a face to see only that person's photos, or a shop to see only the photos from there."],
    ['Hold a photo', 'In All photos of your own album, hold a photo until they wiggle, then drag it to the space it should have.'],
    ['Rank the shops', 'In your own album, tap Rank now to go one at a time, or hold a shop and drag it where you want.'],
    ['Blue crown', 'The best shop of a ranked album, shown at the top with 2nd and 3rd.'],
    ['Photos in the ranking', 'Tap a shop to see its photos large and comment on them.'],
    ['Places in an album', 'Give each photo its shop, one after another, or remove a shop you added by mistake.'],
    ['Go again', 'Plan the same places another day.'],
    ['An open photo', 'Swipe for the next one, love it, share it, comment, or tap the three dots to edit your comment.'],
    ['Shop on a photo', 'Tap it to say which shop your photo is from: any shop, saved or not.'],
    ['Press and hold an album', 'Hide it from friends, delete it, or leave it.'],
    ['Show to all my friends', 'Off, only the people in the album see it.'],
    ['My photos', 'Every photo you added, by day, with the loved ones and comments.'],
    ['Month with mates', 'Your month in one picture, ready to share.'],
  ] },
  { title: 'Event page', lines: [
    ['Pencil', 'Change the date and time.'],
    ['Co-host', 'Let up to five friends help run it.'],
    ['Days of a trip', 'Swipe, or tap a day, to see the next one.'],
    ['Private event', 'Only people you invite, or give the password to, can see it.'],
    ['Invite friends', 'Invite people who use the app.'],
    ['Share your plan', 'Send a link; friends can RSVP without the app.'],
  ] },
];
