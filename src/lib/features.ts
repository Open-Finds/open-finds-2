/**
 * Features that are built but switched off for now.
 *
 * Trips: the client asked (2026-10-05) for the Plan a Trip button to go until
 * trips are ready. Only the ways in are hidden — the trip pages, routes and
 * existing trips all still work, so flipping this back on restores everything.
 */
export const TRIPS_ENABLED = false;

/**
 * Discover's feed of what friends save, review and plan, with their free days (pages/Friends.tsx). The founder (25 Dec 2026)
 * made that page shared albums instead (pages/Albums.tsx). The feed is hidden, not deleted: true brings it back,
 * with the switch on an event that only makes sense beside it.
 */
export const FRIENDS_FEED: boolean = false;
