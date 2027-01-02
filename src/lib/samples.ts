import type { Pick } from './picks';
import { addDays } from './planDays';
import { localDate } from './planner';
import type { SavedVenue } from './supabase';

/*
  Made-up places for the staging app (founder, 26 Dec 2026). None of them exists: the names are invented, the addresses have no
  street number, and every one says "Sample". Real venues must never be shown as paying us, or as having a pop-up, when they don't.
*/
const venue = (id: string, name: string, address: string, type: string, lat: number, lon: number, picture: string, tags: string[]): SavedVenue => ({
  id: `sample:${id}`, user_id: '', created_at: '', name, address, type, link: null, lat, lon, tags, collection: null, visited: false, personal_note: null, rating: null,
  photo_url: `/brand/looks/${picture}.webp`, photo_checked_at: 'public',
} as SavedVenue);

export function samples(now: Date): { popUps: Pick[]; picks: Pick[] } {
  const today = localDate(now), on = (start: number, end: number) => ({ from: addDays(today, start), to: addDays(today, end), sample: true });
  return {
    popUps: [
      { venue: venue('p1', 'Midnight Dumpling Cart', 'Sample Lane, Haymarket NSW 2000', 'food', -33.8797, 151.2045, 'pixel-scene', ['category:food']), about: 'Late-night dumplings from a cart that moves on after the weekend.', hours: '6 pm to midnight', ...on(-2, 3) },
      { venue: venue('p2', 'Second Spin Record Fair', 'Sample Street, Marrickville NSW 2204', 'activity', -33.9111, 151.1553, 'collage-scene', ['category:activity']), about: 'Crates of second-hand vinyl, two DJs and a coffee van.', hours: '10 am to 4 pm', ...on(1, 2) },
      { venue: venue('p3', 'Mango Season Bar', 'Sample Parade, Bondi NSW 2026', 'dessert', -33.8908, 151.2743, 'poster-scene', ['category:dessert']), about: 'Everything mango: shaved ice, soft serve and sticky rice.', hours: 'Noon to 9 pm', ...on(5, 12) },
      { venue: venue('p4', 'Paper Lantern Night Market', 'Sample Road, Cabramatta NSW 2166', 'food', -33.8947, 150.9357, 'cartoon-scene', ['category:food']), about: 'Thirty stalls, lanterns to make and a lion dance at 8 pm.', hours: '5 pm to 10 pm', ...on(9, 9) },
    ],
    picks: [
      { venue: venue('s1', 'The Tin Lantern', 'Sample Street, Newtown NSW 2042', 'bar', -33.8981, 151.1749, 'comic-scene', ['category:bar']), about: 'Small bar with a courtyard. Two-for-one spritz for people from The Unsaved, Tuesday to Thursday.', sample: true },
      { venue: venue('s2', 'Saltbush & Smoke', 'Sample Street, Surry Hills NSW 2010', 'food', -33.8861, 151.2111, 'paper-scene', ['category:food']), about: 'Wood-fired plates to share. Good for groups of six or more.', sample: true },
      { venue: venue('s3', 'Cloud Nine Creamery', 'Sample Avenue, Parramatta NSW 2150', 'dessert', -33.8150, 151.0011, 'poster-scene', ['category:dessert']), about: 'Gelato made each morning, with a free second scoop on your first visit.', sample: true },
    ],
  };
}
