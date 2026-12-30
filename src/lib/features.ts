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
 * The other seven themes (lib/looks.ts). The founder (30 Dec 2026) wants one look, in light and dark, and no name for it. Hidden, not deleted:
 * a theme saved on a phone is ignored, not wiped. To bring them back, turn this on and list their modes in index.html again.
 */
export const THEMES_ENABLED: boolean = false;

/**
 * Our picks: venues that pay to be seen in Discover's For you, one in every eight places at most (founder, 27 Dec 2026). Off until there are
 * real ones; the staging app shows the made-up venues (lib/samples.ts). Every one says "Sponsored".
 */
export const SPONSORED_PICKS: boolean = false;

/**
 * Delete my account (founder, 28 Dec 2026). It needs the delete-account function and 20270119120000_delete_account.sql on the
 * database this build uses. Both are on staging since 29 Dec 2026, not on the live database: put them there first, or turn this off.
 */
export const DELETE_ACCOUNT: boolean = true;
