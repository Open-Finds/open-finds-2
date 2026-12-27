/**
 * Features that are built but switched off for now.
 *
 * Trips: the client asked (2026-10-05) for the Plan a Trip button to go until
 * trips are ready. Only the ways in are hidden — the trip pages, routes and
 * existing trips all still work, so flipping this back on restores everything.
 */
export const TRIPS_ENABLED = false;

/**
 * The first Discover page: friends' free days, a box to post from and everything they do in one list (pages/Friends.tsx). The
 * founder (25 Dec 2026) made that page shared albums instead (pages/Albums.tsx). Hidden, not deleted. What mates do is
 * on the new Discover (pages/Discover.tsx, 26 Dec 2026).
 */
export const FRIENDS_FEED: boolean = false;

/**
 * Our picks: venues that pay to be seen in Discover's For you, one in every eight places at most (founder, 27 Dec 2026). Off until there are
 * real ones; the staging app shows the made-up venues (lib/samples.ts). Every one says "Sponsored".
 */
export const SPONSORED_PICKS: boolean = false;
