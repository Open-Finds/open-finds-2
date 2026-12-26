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
 * Our picks (hidden from Discover since 26 Dec 2026, until venues pay): venues that pay to be seen there (founder, 26 Dec 2026). Not shown
 * anywhere now: Discover lost the section, and the made-up venues (lib/samples.ts), until there are real ones. Every one says
 * "Sponsored", and they are never mixed with places people chose for free.
 */
export const SPONSORED_PICKS: boolean = false;
