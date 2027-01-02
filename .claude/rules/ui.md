---
paths:
  - "src/**/*.tsx"
  - "src/**/*.css"
  - "tailwind.config.js"
---

# UI and UX rules

These are the standards every screen is held to. They set quality and consistency, not one fixed look. If research supports something better, propose it, then change it everywhere.

## The gold standard: the album page
`src/components/AlbumHome.tsx` is the founder's favourite screen. Copy its principles, not its exact layout:
- **A real photo leads.** Content is the decoration.
- **Tiles preview what is inside.** The ranking tile shows the ranking, the comment tile shows the latest comment. Never a bare link or an icon in a box.
- **The whole tile is the button** and opens one thing.
- **Size shows importance.** One main action stands out; the rest is quieter.
- **One family.** Same corners, same gaps, aligned edges, no box inside a box.
- **It fits one screen** when the content allows. Detail opens on tap.

Use tiles for overview pages: Home, an album, an event, a plan, a venue. Do not use them for long lists, forms, search results or the calendar, where people scan or fill in order.

Known room to improve on it: names cut off on small photos, an empty ranking row using space, photos repeated when an album has few, and tiles that do not show they open.

## Principles, and what each means here
| Principle | Rule |
| --- | --- |
| Familiarity (Jakob) | Use the pattern people know from popular apps. Be original in style, not in how things work. |
| Consistency (Nielsen 4) | Same job, same control, same place, same words, on every page. |
| Fewer choices (Hick) | One main action per screen. Put rarely used actions behind "…". |
| Reach and size (Fitts) | Main actions low on the phone and large. Destructive ones away from them. |
| Recognition (Nielsen 6) | Icons have words, except back, close, "…" and others people truly know. |
| Status (Nielsen 1, Doherty) | Respond visibly to every tap at once. If the result takes over 0.4 seconds, show progress. |
| Safe to explore (Nielsen 3, 5) | Prefer Undo. Ask "are you sure?" only for what cannot be undone. |
| Grouping (proximity, common region) | Group with space first, a tile second. Never add a border just to separate. |
| Hidden complexity (Tesler) | The app does the work: good defaults, remembered choices, nothing asked twice. |
| Peak and end | Spend delight on the best moment and the last one: a plan made, everyone in, an album shared. |

## One way to do each thing
Reuse these. Do not write a new version. If one does not fit, improve the shared one.

| Job | Use |
| --- | --- |
| Button | `Button` (`src/components/ui/button.tsx`) or the matching `.btn-*` class: one orange main button a screen, the quiet soft one for the second and for small ones, soft red for taking away. No hand-styled action buttons. |
| Page heading | None on the menu's own pages: the menu says where they are, so the top holds something useful (a greeting, the sides, the month), with the page's name for screen readers only (founder, 27 Dec 2026). A page with Back keeps its title: `PageHead` or `FullPage`. `PageTitle` elsewhere |
| Making something: a plan, an album, photos, a place | `CircleButton` (`src/components/CircleButton.tsx`): the orange circle at the bottom right, above the menu. One job a page, never a list to choose from, and no other button on that page does the same. Its words are written on it while the page is empty. In an album (`.circle-look`) it ends the last row, so it covers nothing. Never on Home or Discover (founder, 2 Jan 2027) |
| The sides of one page | `PageTabs` (`src/components/ui/page-tabs.tsx`): small words at the top left, in place of the title, with an orange line under the chosen one. Tap a word, or swipe over the page (`src/lib/swipeSides.ts`); a Quick Find card, a photo row and anything else that moves sideways keeps its own swipe, and a page with Back never changes side (founder, 27 Dec 2026). Used on Discover and You |
| A side with nothing on it yet | `EmptySide` (`src/components/EmptySide.tsx`): a picture of what it becomes and a line; the main action is the page's circle, with its words on it. No search or filter while there is nothing to search |
| Any of a few short answers, each on or off | `TickButtons` (`src/components/TickButtons.tsx`), such as when to be reminded |
| Choosing a setting (size, order, light or dark) | `SegmentedControl`. Never for changing page |
| A screen over a page, with Back | `FullPage` |
| The top of a page in the app's own frame, with Back | `PageHead` |
| A small tool: edit, confirm, choose | `Dialog`: centred, with an X. Never a main page, never a sheet from the bottom. |
| More actions | `MoreMenu` ("…"), or `MoreWindow` when a hold opens the same list. A row in any list (a collection, a friend, a guest, a place) has "…" at its right, never a row of small icons and never a bin or a pencil by itself, also when there is only one action. A window that needs more than a list uses `MoreRow` for its lines. Removing somebody always asks first (`ConfirmDialog`). In Collections, a tap opens the collection, so in the Custom order it has the dots at the left and "…" at the right |
| A choice between two or more big answers | `ChoiceTile` and `AnswerLine` (`src/components/PlanFlow.tsx`): one question at a time |
| Several photos at once | `PhotoBar` and `usePhotoJobs` (`src/components/PhotoJobs.tsx`) |
| Holding something | `useHold` (`src/lib/useHold.ts`), 0.4 seconds everywhere |
| Just happened, with or without Undo | `useUndoNote`: a dark bubble over the page that goes by itself. `floating()` puts it above the menu. Never a line of words left on the page |
| Opening Google Maps, for one place or a whole plan | "Directions" with the `Navigation` arrow, and `mapsDirectionsUrl`. Never "Open in Maps" or a pin (founder, 30 Dec 2026). On a venue's own page `mapsVenueDirectionsUrl`, which knows the venue; reading about it on Google is another job, with its own row there |
| Confirm something permanent | `ConfirmDialog` (`keep` names the way out where "Cancel" could be read as the thing itself: "Keep event") |
| Leaving with something not saved | `LeaveDialog`: "Leave without saving?", Keep editing, Leave. The same words everywhere (founder, 28 Dec 2026). Not for a new plan: it is kept as a draft, so nothing is asked and a short note says where it is (founder, 30 Dec 2026) |
| Something has worked | `SavingButton` or `DrawnTick` (`src/components/DrawnTick.tsx`): the tick draws itself in the button or line that was tapped, and the words change ("Saved"), only once it has really worked. For a place, a plan, invitations, a review, a setting, photos. Hearts keep their pop, confetti is only for "I'm in" (founder, 28 Dec 2026) |
| Who is coming, with their answers | `RsvpList` (`src/components/Shared.tsx`): the name, the answer at the right, then "…". Each signed-in person once (`onePerPerson`), with their newest answer (founder, 30 Dec 2026) |
| Several people together | `Faces` (`src/components/Face.tsx`): overlapping, the first on top, up to four and then a number. Never another version (founder, 28 Dec 2026) |
| Settings | `SettingsGroup` and `SettingsRow` (`src/components/SettingsRows.tsx`): a row with an icon, a plain name, how it stands now and a chevron, which opens a `FullPage` with the same name. No fold-outs, no box inside a box (founder, 28 Dec 2026) |
| Signing in | `LoginPage` (`src/pages/Login.tsx`): one page for new and returning people, never a choice between Sign In and Sign Up. Google, then an email address and a code from it; the older password is one tap away. The name and a suggested username are asked after (`ChooseUsername`). Always "Sign in", never "Log in" (founder, 2 Jan 2027) |
| Comments | `PostComments`: chat bubbles with a round Send, wherever they are. A tap on the words opens the same window as the "…", and on my own album or post a line says any comment can be deleted (founder, 2 Jan 2027) |
| A panel inside a window | `SlideUp`, with an X |
| A list something can be taken out of | `CloseUpList` or `useCloseUp`: what is left slides together |
| A short list put in order by hand | `useDragOrder` with dots (`GripVertical`, `data-grip`) at the right of each row: they drag at once and show that it can be dragged, with no line of words. A tap on them offers Move up and Move down, and the arrow keys work. No "…" beside them: a tap on the row opens the rest (founder, 29 Dec 2026) |
| Swiping a row away | `SwipeRow`: left shows a red Remove with its name, then Undo. Only ever a shortcut: Remove is also in what a tap on the row opens. It slides over once by itself on each phone. Only in Create plan so far; try it there before using it elsewhere (founder, 29 Dec 2026) |
| A few cards to swipe in one tile | `SwipeTile`: five at most, with orange dots that move with the finger and no arrow, never moving by itself. Its purple label is at the top left, and its round buttons at the top right with "…" last, as on every tile and row (founder, 30 Dec 2026) |
| A venue on a card | `VenueWords` (`src/components/VenueWords.tsx`): its name, then "Cafe · Newtown", at the bottom of its photo with a fade. White on a photo, black on soft purple without one. The same in For you, Quick Find and Places; never a purple name label there (founder, 28 Dec 2026) |
| Filtering a list | The parts in `src/components/FilterParts.tsx`, in a `Dialog` that fits one phone screen: kinds of place as icon tiles, a row for one choice, a line with a chevron for a long list (it opens a tick list in the same window), then Clear and a main button that counts ("Show 23 places"). For you and Places share it. Never a wall of chips (founder, 28 Dec 2026) |
| Where a photo or place comes from | `PhotoCredit`: "Google Maps · Photo: Sam Lee", small, under or on the photo. Google requires it, untranslated, on its photos and on every place straight from Google, also without a photo. Never on people's own photos, and never a "From Google" label (founder, 28 Dec 2026). Google's addresses stop working after about a month: a photo that won't load asks for a new one (`renewPhoto`), never an empty tile |
| Round button | `.photo-round` on a photo, `.page-round` on a page. 40px to look at, 44px to tap |
| Seeing that it is a button | Never a white button on a white card with only a thin grey edge (founder, 30 Dec 2026). On a photo or a cover: the dark `.photo-round` with `.photo-chip`, Back too. On a page: `.page-round`. Editing a card: the small soft purple button with a pencil and the word "Edit" |
| Name on a photo | `VenueLabel` / `.venue-label`: straight, two lines before it is cut. A label says something worth knowing ("2 friends saved this", "Next up"), never decoration. Only an album's own name leans |
| Loading | `PageSkeleton`, or the searching quokka |
| Failed to load | `LoadError`, with a way to try again |

| Clearing a time | `ClearTime`: an X inside the field, wherever a time is chosen. Never a line of words, and never a bin: a bin takes the whole place away (founder, 30 Dec 2026) |
| Photos on their way | `UploadBar`, and the button counts ("Adding, 12 of 18 in"). One that fails is tried again, and trying again sends only the rest. What does not fit (50 in an album, 10 videos each) is said before anything is sent (founder, 30 Dec 2026) |
| Places into a collection | `PickPlaces`: my saved places to tick, several at once |

**Hold and drag.** Hold and let go opens the same options as the item's "…", everywhere. Hold and drag moves it, where things can be moved, and it is saved at once with Undo. Selecting several and moving things start from a visible button. Anything done by holding, swiping or dragging can also be done by tapping.

In Create plan the stop has no "…", so holding it opens the same window as a tap, and a trip's days change with the tabs only: a sideways swipe belongs to the stops (founder, 29 Dec 2026).

**Chosen.** A solid orange frame and a tick on the thing's own background, in light and dark. Never an amber or brown tint (founder, 26 Dec).

**Words.** One name per thing across the app. People are "friends", never "mates" (founder, 27 Dec 2026). Photos: "Move to album" (it leaves this one), "Add to album" (it stays too), "Delete". Buttons say what happens ("Add photos", not "Submit"). Short, friendly, plain. "Create plan" for starting one, "Plan it" on a place, never "event" for making one; "Cancelled" with two l's; "Album", never "memory" (founder, 28 Dec 2026). Errors say what went wrong and what to do next.

## Measurements
- **Corners:** 16px tiles and windows (`rounded-lg`), 12px fields (`rounded-md`), 10px inside a control (`rounded-sm`), full for buttons, chips and round buttons. No others, except a theme's own shapes.
- **Space:** 8px between tiles, 16px page edge, 24 to 32px between sections. Stay on multiples of 4.
- **Tap area:** never under 44px, 48px or more for main actions. Buttons look 48 (main), 40 (second) or 36 (small) high. A small-looking control still gets the full tap area.
- **Text:** the named roles only (`text-title`, `text-heading`, `text-body`, `text-small`, `text-label`...), not `text-sm` or `text-xs`. Nothing under 12px.
- **Contrast:** 4.5:1 for text, 3:1 for large text, icons and control outlines. Words on a photo need a fade or a label behind them.
- **Wide screens:** a page to read or fill in is at most about 700px (`ux-narrow`); cards and lists go to two or three columns; the menu stays beside a full page (`beside-menu`). The phone's layout never changes for it.
- **Long names:** wrap to two lines before cutting off. Never cut off the only place a name is shown.

## Colour, themes and type
- Colour has meaning, not decoration. Orange is the main action, and the frame round what is chosen. Purple is the second colour: second buttons, tiles without a photo, when the next plan is, and Visited (founder, 26 Dec 2026). Everything else is a plain background, black (or white) words and photos. Red: destructive. Blue only inside an album, for a ranking's letters, for people's initials and for calendar dots (founder, 26 Dec 2026). These are defaults: propose a better use if there is a reason, and apply it everywhere.
- Never rely on colour alone. Add a word or an icon.
- Use tokens from `src/theme.css` and `src/index.css`. No hex values, `text-white` or `bg-black`.
- The app has one look, in light and dark (founder, 30 Dec 2026). It has no name in the app; in code it is `simple`. Appearance in Settings only offers light, dark or the phone's own setting. The brush font is only for the logo and album pages there; headings are Bricolage Grotesque.
- The other seven themes are hidden, not deleted (`THEMES_ENABLED` in `src/lib/features.ts`). They live in `src/lib/looks.ts` and `src/looks.css`. A theme changes style, never layout. Each has one heading font, used for every heading; a heading that is not h1 to h4 needs `look-heading`.
- The brush font is never on anything people use or scan: no buttons, menu words, dates or details.
- Body text is Bricolage Grotesque. One art style (founder, 30 Dec 2026): the logo, the pin, the app icons, the quokka and every drawn placeholder are flat colour, never a colour fade, soft shading or blush. The only logo is the SVG set the founder supplied on 18 December 2026 (`BrandWordmark`, `BrandLogo`): on light, white letters with a black outline; on dark, black letters with a white edge; one orange for the pin and the underline, one purple ring with the same line along both of its edges where it crosses the pin (founder, 2 Jan 2027). Every earlier logo is a prototype: never use one. The quokka has a black line, an orange backpack and its yellow bookmark. The quokka is a sticker on light and dark: a white edge with a thin black line round it. No drawn people: the quokka is the only character. A real photo always comes before a drawing. Not for real photos, small line icons, or the six themes that have their own quokka.
- AI Save says what it is doing (`AiSaveSteps`): a step is ticked only when it has really passed, never on a timer; one that isn't needed is left out; if one fails the list stops there and names it. The quokka says a tip only when it is tapped (founder, 28 Dec 2026).

## Bringing it to life
- Lead with people's own photos, faces and words. That is what makes it feel alive, more than effects.
- Motion explains: where something came from, that a tap worked, that something was finished. 150 to 300ms, never blocking the next tap.
- One celebration per journey, at the end. Everyday actions stay quick and quiet.
- One quokka on screen at a time. It moves between spots, never jumps. Loops only while something loads. The one exception is the cover of a plan with no photo of its own or of its places: two quokkas stand full body by the harbour, one winking and one waving, because a plan is about going together. Nothing covers them, and the background is a place, never a plain colour (`QuokkasTogether`, founder, 30 Dec 2026).
- Respect reduced motion.
- Empty states show what the page will become and offer one action.
- If a lively idea makes a task slower or less clear, the task wins.

## Fixed places
- The menu never moves: Home, Discover, Plans, You. Nothing in it makes things: the circle on each page does (founder, 2 Jan 2027, in place of Add). You is the person's own picture, or their first letter, with an orange ring when they are there. Home offers Paste a link until somebody has saved three places, because a link can't be shared into the app on an iPhone. Discover has two sides, For you and Friends (founder, 27 Dec 2026), with an orange dot on Friends when a friend did something new. It opens on For you: places chosen from what this person saves, likes, reviews and hides, one under the other, for as long as there are any (`PlacePost`). It is anonymous: it never says who saved a place, and a number of savers only from three up (founder, 27 Dec 2026). It is for exploring new places, not for what friends do: what they have not looked at comes first, and about one in three is a kind they don't usually save. No heading over a place; a label on its photo only when it says something ("5 people saved this", "Sponsored"). Under each photo are Like, Review, Plan and Save, and "…" (Share, Not for me, Something's wrong here) is on the photo (founder, 28 Dec 2026); reviews open under the place, never in a window, and close with the same button or Hide reviews at their end. That button always says Review, with how many; the stars are with the place's details on the photo (founder, 28 Dec 2026). On top is one search box with the suburb in it, which stays there while the page scrolls; under it one Filter button, never a row of filters, which scrolls away (founder, 28 Dec 2026); what is searched or chosen shows as pills with an X beside it. The search reads normal sentences (founder, 30 Dec 2026, `src/lib/plainSearch.ts`): "food in Sydney", "best ramen newtown", "vegan brunch near me". It is worked out on the phone, with no AI; words it does not know are a venue's name, and what it can't check ("tonight") it says so. A suburb in a search counts for that search only. The answer is the same feed, never a list. At its end: look within 10 km, then 25, and Search TikTok second, because what people find there comes back through Share. An empty search box shows what was searched lately, which can be cleared, and a few ideas. One place nearly fills the screen (`.place-photo`), with Plan and Save above the menu and the next one just showing (founder, 30 Dec 2026). It never runs dry (founder, 28 Dec 2026): when what is new ends, about ten new places from Google follow (once a day for each person, at most 100 people a day for the whole app), then their own places they have not been to with Plan it as the main button, then what they have seen before. A search or filter shows their own places that fit first ("In your places"), and one that finds fewer than a page (20) is filled up from Google (founder, 30 Dec 2026), and the number at the top counts everything on the page, Google's too. The filter's button says the same number the page will. A wide area (Blue Mountains, Hunter Valley: `src/lib/regions.ts`) is searched as wide as it is, with or without "in". "Activity" leaves out parks, and a part of town such as Darling Harbour is never a place. All this: it counts as one of the person's ten Quick Find searches a day, the same search is asked once a day, and never for a dietary need, which Google can't check. Discover and Quick Find only ever show places to go out to (founder, 30 Dec 2026): offices, clinics, trades and anything Google can't name a kind for are left out of a typed search (`isOuting`), and nothing at all is better than a wrong place. Saving and planning still find any place. Otherwise Google is asked only for a suburb, and once for a place's missing photo. A place from Google has Plan and Save, no likes or reviews, and no label: only the small credit line. Quick Find, the swipe cards of new places from Google, is hidden, not deleted: this search does the same (founder, 30 Dec 2026). Home's The Unsaved tile is swiped: right to discover more, left to see the venue (`UnsavedTile`). Two buttons took too much of it (founder, 27 Dec 2026). Its photo shows both ways by itself, once on every visit to Home and every refresh, also for somebody who has swiped it before: the founder's exception to the motion rule (3.6 seconds, 29 Dec 2026), so people see what the tile does. No other tile does this. Both can be tapped too. It is never the small size. It starts on free places and asks Google only at the first swipe or choice. Friends starts with one small bar to share something (`ShareBar`): places, photos, rankings and events, never a box for writing. Then what friends did, newest first, one card for each thing (`MatesFeed`), however long ago (founder, 28 Dec 2026), and it ends. What friends save is not shown there or anywhere else in Discover.
- You is a profile (founder, 2 Jan 2027, `YouHead`): my name at the top, then my picture with a line about me and Edit, my friends (`FriendsStrip`, the same row as on Discover's Friends side), and my top 3 places (`TopPlaces`). Under those its two sides, Albums and Places; it always opens on Albums (founder, 27 Dec 2026). A friend's page (`FriendPage`) is built from the same parts: what we can do together first, then their top 3, which a tap saves. Anybody who is not a friend yet only has a name and where we met.
- A venue's page has two ways to Google Maps, for two jobs: Directions goes to the venue, and "See it on Google Maps", just above Reviews, opens Google's own page of it (reviews, photos, hours). Google's reviews are not shown in the app: they cost money each time and may not be stored (founder, 30 Dec 2026).
- A venue's page shows five tags at most, the most telling first (`shownTags`), including the food its own name says. KBBQ, K-BBQ and Korean barbecue are one word to every search of saved places (`plainWords`).
- A link to a venue is short and readable, `/p/<name>-<code>` (`sharedPlacePath`); a place Google has not confirmed keeps its long link. On an Android phone, a venue or event link offers "Open in app" once.
- A venue's page has everyone's reviews and photos where the map was; Directions still opens Maps (founder, 27 Dec 2026). Reviews show a first name. A photo in one is seen by others only once an admin has passed it (Admin, Reports and photos; the Overview, the tab and the bell show what waits), and every review can be reported and its writer blocked.
- An admin can make a review's photo the place's picture, in place of Google's (founder, 27 Dec 2026). The review form says so: keep that line. Photos from albums are never used without asking their owner.
- Venues that pay always say "Sponsored", in full, on the place itself. In For you they are at most one place in eight, never near the top, and never in a search (founder, 27 Dec 2026). Nowhere else are they mixed with places people chose for free. Made-up ones are for staging only and always say "Sample" (`src/lib/samples.ts`).
- Plans has the month at the top, with its arrows, and the circle starts a plan, on the chosen day if there is one. What else a day offers (Birthday, Finish plan, Add photos) is right under the calendar, never below its events (founder, 28 Dec 2026). Under it, one `SwipeTile`, like Home's: everything on the chosen day, or the next five plans when no day is chosen or it has nothing. All but its first card are in the list below too, so nothing is only behind a swipe (founder, 27 Dec 2026).
- The calendar is swiped sideways for the month beside it, up to fold it to one week and down to open it (`useCalendarSwipe`; founder, 2 Jan 2027). The small bar under it, the month's name and the arrows do the same with a tap. Once the page has been scrolled, up and down belong to the page.
- The calendar: every date is a square to tap, with a day's photo filling it and the dots on it: up to three side by side, or two that overlap and "+2", always inside the square. Every row is the same height, today and the chosen day are the same square as a photo, and the number is in its exact middle. The line of a trip runs along the bottom edge of the squares, photos too, and never adds height (founder, 29 Dec 2026). A ring is an invitation not answered yet, or a maybe; a cake is a birthday, and a pencil is a plan not finished yet. One said no to leaves the calendar and waits under Not going. The colour buttons fade out at the right while there are more, with Colours beside them: one colour for a whole kind, and names for a person's own.
- A plan somebody started and left is a draft (founder, 30 Dec 2026): on the date picked for the plan, not the day it was being made, or under Date to be decided. It starts to exist once a date is picked or places are added, never from only opening Create plan or tapping Plan on one place. Its day's main button is Finish plan; Discard, with Undo, is behind its "…". Every new plan is a draft of its own and never mixes with another. It is on that phone only, nobody else sees it, and it goes when its day has passed, or 30 days after the last change without a date (`src/lib/planDrafts.ts`).
- A plan can have somewhere to meet before its first place (founder, 30 Dec 2026): "Meet somewhere first?" over the places in Create plan, and the first row of the plan's page. Its time, like every stop's, is optional and starts blank. A one-day plan starts when people meet, else at its first place's own time, and is all day only when neither has one.
- After a plan is made its page asks "Who's coming?" once, with Not now (founder, 30 Dec 2026). Saying yes offers the person's own calendar (Google, Apple, Outlook or an .ics file) on the answer itself: a plan that lands in everybody's calendar is what sets the app apart. Never say it is on a calendar when it is not.
- A plan with no date yet tells its host how many are waiting for one, and reminds them once after a week. Picking the date, or changing a plan somebody answered without the app, offers to send the link again (`ResendLinkDialog`): only the link reaches people without an account, and they save the plan to their own calendar from it (founder, 30 Dec 2026).
- When a plan's day, time or meeting place changes, everybody who said yes or maybe is told, and an invitation says who, what and when. Its places too (founder, 31 Dec 2026): one notice for a whole round of editing, sent once nothing has changed for 5 minutes, which says what is different ("Added Gamma. Removed Beta.") and goes away if it is all put back. People are asked "Still in?" only when where they go first is another place.
- Marking a place visited opens "How was …?" once: stars, a few words and photos, with Not now (founder, 30 Dec 2026).
- Until somebody says where they are, Discover, Quick Find and Surprise me all start in Sydney. Nothing asks twice, and Surprise me never quietly drops its distance; its places are near one another.
- Save a place: the link is the orange button, then screenshots; typing it in by hand is one tap away (founder, 30 Dec 2026).
- A chosen day that has been offers Add photos in place of Create plan (founder, 30 Dec 2026).
- Before the day, the orange button at the end of a plan's page says Invite friends and opens the same window as Invite beside the RSVPs, with the link in it; afterwards it says Share (founder, 30 Dec 2026).
- What AI Save read but could not find is named, also after the rest is saved. Places waiting to be confirmed show on Places (`ToConfirm`) as well as under Notifications, where every post can be opened again (founder, 30 Dec 2026).
- A collection's page: who is in it on one row, then Create plan and Add places side by side. An empty one offers Add places, never a plan.
- A birthday is a reminder, not an event: it comes back every year, opens a small window (a photo, Plan something, Send a message, Remind me, a private note), and nobody answers it. Its photo is only for the person who added it: round in lists, on the big tile, and on its day in the calendar every year with the cake on it, unless that day has a photo of what was done (founder, 2 Jan 2027). A person's own is shown to friends only when they switch it on (founder, 28 Dec 2026).
- Reminders are each person's own, on the plan's page. Whoever made an album can change the day it was, in its options, unless it has a plan, whose date counts.
- A plan's cover is its own photo, else the first photo among its places (with Google's credit), else the two quokkas (`EventCover`, founder, 30 Dec 2026). Home picks the same way.
- A plan's page changes after the day: its album, who went and where you went come first. Plans shows what is over under Been and done.
- The bell is top right on every main page, level with the top row. Settings is the gear to its left, in the same spot on Home, Discover, Plans and You (`SettingsButton`; founder, 2 Jan 2027); pages with Back have only the bell or their own "…", so the bell never moves. On a computer Settings is in the menu; the photo is changed in Edit profile, at the top of Settings. The privacy policy, terms and how to delete an account are one text (`src/lib/legal.ts`) for the app and the public pages /privacy, /terms and /delete-account: change it when the app starts to store or send something new.
- Home shows something live from every page, on one screen where it fits: invitations waiting, the next five plans, friends, the five places saved last, somewhere new, the latest album, how many places were visited and the latest ranking. Buttons on its tiles are round symbols, one in the top right corner, so words keep the full width; only an empty spot's one main action has words. No week: the event at the top is enough. Every tile shows real content, never just a link to a page. One label only, on the event at the top, with its date; other names are plain words on the photo (founder, 26 Dec 2026).
- That is our own Home. Everyone can change theirs in Edit Home (in Settings, or hold a tile; no button on Home): which widgets, their order, and Small, Tall or Wide. Every Small is the same size, half across; no tile has a width of its own. A new widget goes in `src/lib/homeLayout.ts` and must work in every size it offers, with nothing in it, and with long names. Invitations are not a widget: they always show at the top.
- Back is top left, with the title and Done beside it, and that row stays at the top while the page scrolls. The phone's Back button does the same thing, and so does a swipe right in the Android app (`src/lib/swipeBack.ts`), from anywhere that does not move sideways itself, which presses the arrow on screen. A short message with Undo can be swiped away (`SwipeAway`).
- The keyboard opens only when someone taps a field.

## Before you say it is done
Open the screen and look at it. Take screenshots. Do not report from code alone.
1. **Phone sizes:** 360 and 412 wide, then a computer width. Nothing cut off, overlapping or scrolling sideways.
2. **Real content:** empty, one item, many items, a very long name, no photo, slow or failed loading.
3. **Light and dark:** both, every time.
4. **Beside its neighbours:** compare with the album page and the page before it in the journey. Same buttons, corners, gaps, back arrow, wording?
5. **By someone new:** is the main action obvious in a few seconds? Can every mistake be undone?
6. **Access:** labels on icon buttons, visible keyboard focus, larger phone text still works.
7. **Consistency sweep** done (see `CLAUDE.md`).

Fix what you find, then report. List anything you could not check.
