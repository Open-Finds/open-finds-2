import { useEffect, useState } from 'react';
import { SPONSORED_PICKS } from './features';
import { stagingSupabase } from './publicRecommendation.js';
import { fetchSponsoredVenues, recordSponsoredEvents, type SavedVenue } from './supabase';

/** A venue Discover shows for a reason other than friends: a pop-up (it has days), or a venue that pays to be there. */
export type Pick = { venue: SavedVenue; about: string; /** YYYY-MM-DD, a pop-up's first and last day. */ from?: string; to?: string; hours?: string; /** Made up, on staging only. */ sample?: boolean };

const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
/** "On now, to 4 Jan" or "2 Jan to 4 Jan". */
export const popUpDays = ({ from, to }: Pick, today: string) => !from || !to ? '' : from <= today ? to === today ? 'Last day today' : `On now, to ${day(to)}` : from === to ? day(from) : `${day(from)} to ${day(to)}`;

/**
 * Pop-ups and Our picks. The staging app has made-up ones, so the pages can be tried before Pop Market and sponsors are real.
 * They are only loaded when the app talks to the staging database, so they can never show in the live app.
 */
export function usePicks(): { popUps: Pick[]; picks: Pick[] } {
  const [all, setAll] = useState<{ popUps: Pick[]; picks: Pick[] }>({ popUps: [], picks: [] });
  useEffect(() => {
    let live = true;
    if (import.meta.env.VITE_SUPABASE_URL === stagingSupabase) void import('./samples').then((m) => { if (live) setAll(m.samples(new Date())); }, () => {});
    else if (SPONSORED_PICKS) fetchSponsoredVenues().then((venues) => {
      if (!live || !venues.length) return;
      void recordSponsoredEvents(venues.map((v) => v.id), 'impression');
      setAll({ popUps: [], picks: venues.map((v) => ({ about: '', venue: { id: `sponsored:${v.id}`, user_id: '', created_at: '', name: v.business_name, address: v.address, type: v.type, link: v.website ?? v.instagram_link, lat: v.lat, lon: v.lon, tags: [], collection: null, visited: false, personal_note: null, rating: null, photo_url: null, photo_checked_at: 'public' } })) });
    }, () => {});
    return () => { live = false; };
  }, []);
  return all;
}
