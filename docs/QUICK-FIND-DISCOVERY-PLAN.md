# Quick Find discovery: build plan (step 1)

Status: approved and built on `feature/quick-find-discovery`, 24 December 2026 (v1.13.0). Photo function on staging only. Checked there with 10 real Google searches, a save, an Undo and a share. Merged to staging the same day; not live.

Round 2, after the founder's phone test (v1.14.0): quick flicks count, the card follows the finger directly, the next card waits behind, bigger photo, close walks before far ones (over 25 km says Worth the drive), a light vibration, and **From Saved** cards: one of the user's own saves after every third new place, same category, within the chosen distance, at most six. Right opens it; nothing is saved or deleted. **Distance**: walk (up to 10 km), public transport (30 km) or drive (50 km, then any distance) on a slider in 1 km steps. It filters the places Google already sent, so it is free; times are estimates. Starts on a 10 km drive, 25 km for Nature, and remembers each.

**1.15.0 (phone test, 24 Dec):** photos ran out after about 60 cards, so the daily limit goes to 150 a person (founder approved); the photo's name now comes with the search, which saves one lookup per photo at no extra cost; a failed photo is tried again; opening waits 0.8 s for the phone's position instead of 2 s; Quick Find closes a venue page left open under it.

**1.17.0 (founder, 25 Dec):** swiping is unlimited; what costs is the search, so each person gets **ten searches a day** (a category or tag in one area, up to 20 places), counted on the server. The end of a set offers "Find 20 more" for one more search. The first search of the day in a category with fewer than five saves always works. Admins have no daily limits. New places from Google, places other people have saved ("On The Unsaved": free, never says who) and the user's own saves ("From Saved") are mixed evenly from the first swipe. Looking a venue up by name is not counted. Photos stay at 150 a day.

Mock-up: https://claude.ai/artifact/Pb19ZadMG16VR4s5LDbQvD (the "discover and save" version)

## Goal

Quick Find helps people discover a new place nearby and save it. It stops being a planning tool.

**In step 1:** search, always-visible categories, swipe to save or skip, undo, and the existing venue page.

**Not in step 1:** public reviews, visitor photos, sponsored cards.

## What people will see

1. Quick Find opens straight on a card near the last place searched, using the last category (Cafe the first time). With no known place, it asks for a suburb or location first.
2. The search bar and all 7 categories stay on screen. Nature keeps its small switch between walks and parks.
3. Swipe right or tap Save to save. Swipe left or tap Skip to pass. Undo goes back one card.
4. Tapping a card opens the current venue page, with Save, Add to plan, Get directions and Share.
5. "Saved" lists what was saved during this visit.
6. At the end: try another category, search elsewhere, or see the skipped places again.

## How search works

| Typed | What happens | Google charge |
|---|---|---|
| A tag we know ("matcha") | Offered as a tag, then one search near the chosen place | One search |
| One of your saved venues | Opens its page | None |
| A suburb or postcode | Offered as "Near Glebe" | One lookup the first time, then remembered on the phone |
| A venue name | Offered as "Find a place called..." | One search |

Google is asked only after a choice is tapped, never for each letter. This changes today's screen, which looks up a suburb while you type.

## Differences from the mock-up

- **Tags on cards:** Google doesn't give us tags for new places, so most cards will show only the category and distance. We won't guess.
- **Tag searches** show Google's best matches for that word. They aren't checked by us.
- **Lost from today's Quick Find:** the "Your saved venues" card and Plan it on the card. Saved places stay in Saved Venues, and planning is on the venue page.

## The shared venue page

Most of this already exists. The shared page and the step that creates one without saving went live on 23 December for Quick Share.

- **Opening** a card shows the venue page from details we already have. Nothing is stored.
- **Saving** links the person's save to the shared venue, as it does today.
- **Sharing** will send the shared venue page. Today Quick Find sends a Google Maps link.

**Recommendation:** create the shared record only on Save or Share, not on every open. Storing every open would not make Quick Find cheaper, because Google has already charged for the search. It would also store more Google details, and we found no clear permission to keep names and addresses. That storage question is already open for existing venues. This is not legal advice.

## Cost

Google's list prices in US dollars, after the monthly free amount:

| | Free each month | Then |
|---|---|---|
| Search (up to 20 places) | 5,000 | about 3.2 cents each |
| Photo | 1,000 | 0.7 cents each |

- One full set of 20 cards costs up to about 17 cents once the free amounts are used. Most of that is photos.
- 1,000 free photos is about 50 full sets a month across everyone, shared with the rest of the app.
- Today's limit is 200 photos an hour per person. Swiping makes that easier to reach.

**Proposed limit:** 60 Quick Find photos per person per day. After that, cards show the category icon and still work. Only the current photo and the next two are loaded.

Prices: https://developers.google.com/maps/billing-and-pricing/pricing

## Build order

1. **Cards and swiping.** Replace the two side-by-side cards. Keep the existing search, location, nearest-first order and "recently seen" memory.
2. **Save and undo.** Undo removes a save only if that swipe created it. A place saved earlier is never deleted. A failed save brings the card back with a message.
3. **Search bar and categories.** Each category keeps its place when you switch.
4. **Venue page and sharing.** Use the current page and send the shared link. If a shared page can't be made, fall back to the Google Maps link.
5. **Photo limit and credit.** Add the daily limit and show the photographer's name, which Google requires.
6. **Tips and guide.** Update the Quick Find wording in Settings and the quokka's tips.

## Technical notes

- Main files: `src/components/QuickFind.tsx`, `src/lib/quickFind.ts`, `src/lib/apiKeys.ts`, `src/components/VenueDetails.tsx` (share only), `src/lib/guide.ts`, `src/lib/tips.ts`.
- One server change: `supabase/functions/venue-photo/index.ts`, `placePhoto` only. Add a daily `consumeRateLimit` bucket that fails closed, and return the photo's author credit.
- No database migration. Reuse `save-verified-venue` (`venueToken` to save, `shareToken` to share).
- A venue stamp expires after 60 minutes. A later save still works but is not linked to the shared venue, so refresh the search when a set is over 50 minutes old.
- AI Find and AI Discover are not touched. Quick Find makes no AI calls.
- Colours: Save orange, second actions purple, small actions blue.

## Testing

- **Automatic:** swipe both ways, a small drag that does nothing, buttons and keyboard, undo (new save, older save, save still in progress), failed save, category memory, each search type, no location, no results, photo limit, share fallback, phone Back button, reduced motion.
- **Checks:** `npm run check` and `npm run test:security`.
- **By eye:** all app themes, light and dark, phone and desktop widths.
- **On a real phone:** swiping, scrolling, and the keyboard covering the search list.
- **Real Google searches:** about 10 on staging, to judge tag searches and Nature results.

## Approvals needed along the way

1. This plan and the branch name `feature/quick-find-discovery`, made from the latest main.
2. The staging update of the photo function, and the paid test searches.
3. Merging, the live photo function update, and any new APKs.

Rollback: restore the previous Quick Find screen and photo function. No stored data needs to change.

## Main risks

- **Michael's app** receives main automatically, so his version gets the new Quick Find too.
- **Thin results** in quiet suburbs. The end screen must offer a useful next step.
- **Accidental saves.** Undo and the "Saved" list cover this.
