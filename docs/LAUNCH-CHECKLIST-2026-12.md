# Launch checklist — December 2026

Goal: put everything now on staging (`staging-combined`) live on The Unsaved: the live database, the live server functions, theunsaved.app and a live Android app.

Each step needed the founder's OK before it started.

## Progress (9-10 Dec 2026)
- Step 1 DONE: founder backed up live and staging with `scripts/backup-database.ps1` (kept in `Documents/theunsaved-backups`, never in Git).
- Step 2 DONE: live still had 56 updates; Google key is in live's `app_secrets`, OpenRouter in function secrets; AI stays open for everyone (`premium_unlocked` on, 40 AI calls an hour per person as a safety ceiling).
- Step 3 DONE: founder ran `scripts/apply-launch.ps1`; all 28 applied, live has 84; every row count unchanged; security advisors show no errors.
- Step 4 DONE: 9 functions deployed to live with the Supabase CLI (`--use-api`); each starts and refuses signed-out callers.
- Step 5: merge `staging-combined` into `main` (in progress), then a live APK.

## Where things stand (checked 9 Dec 2026)

| Piece | Live today | Needed |
| --- | --- | --- |
| Database updates | 56 applied (last on 19 Nov) | 28 more (`20261123120000` … `20261209130000`) |
| Server functions | 12 running, older versions | 3 new (`discover-venues`, `save-verified-venue`, `venue-photo`) and 9 updated |
| Website (theunsaved.app) | `main`, 209 changes behind | merge `staging-combined` into `main` |
| Android app | none built for live | a live APK |

## Practice run: DONE (9 Dec 2026, nothing live touched)

`scripts/release-rehearsal/rehearse-launch.mjs` built a throwaway copy of the live database (the same 56 updates, with made-up rows that copy live's quirks), then applied the 28 new updates:

- PASS: the result is identical to a clean build of all 84 updates.
- PASS: every existing row (saved venues, plans, stops, profiles, invites, collections, RSVPs) is kept and unchanged.
- PASS: all 31 database test files pass on the result (420 checks, 0 failures).

Limits of the practice run:
- 11 of the 28 updates have no undo script. If one goes wrong on live, the way back is the backup in Step 1.
- Photo storage is a stand-in on the copy; the real check is on live, in Step 3.

## Steps

### 1. Backup (founder)
Take a fresh backup of the live database, the same way as on 19 Nov. Keep it off GitHub and out of chat. Live is on the free plan, so there are no automatic backups.

### 2. Before the database changes (Claude, read-only)
- Check live's update list still shows exactly 56.
- Check the live Google and OpenRouter keys are set on the live functions (names only, never values). If one is missing, the founder adds it in Supabase.
- Check AI Save's limits on live (daily allowance, spending cap) and agree them with the founder before AI Save is switched on.

### 3. Database updates (Claude, one at a time)
Apply the 28 updates in order through the Supabase connector. After each one, run its quick check. Stop at the first surprise. Never `supabase db push` (see `production-database-release` notes).

### 4. Server functions (Claude)
Deploy the 3 new functions and update the other 9 from `staging-combined`. Then one real test each (costs a few cents of Google or AI use, agreed first).

### 5. Website and app (Claude)
- Merge `staging-combined` into `main` (pull request, checks must pass). Vercel publishes theunsaved.app.
- Build the live APK.
- Founder tests on the phone: sign in, AI Save one post, Quick Share (Messenger preview), create an event, invite a guest.

### 6. After
- Keep staging working for future testing.
- If something breaks badly: put `main` back to the previous version (website), and restore the backup (database) only if data is affected.

## Open questions for the founder
- AI Save daily limit for live users (earlier leaning: 5 a day without an account).
- Who gets the live APK first (only you, or Michael and friends too)?
