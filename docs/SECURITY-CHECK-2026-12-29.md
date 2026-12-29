# Security check, 29 December 2026

Read-only on the live database (rules, permissions, function text, settings; no rows). Code checked on feature/speed-and-trust.

## Fine
- Sign-in: every paid or private server function finds out who is asking from a checked sign-in. The app's kept copy only draws the screen.
- Money: prices come from Stripe by name on the server, never from the app. Premium is only given by Stripe's signed message. Payouts must be over $0, the visit rate between $0 and $100. There are no free trials to repeat. A failed card keeps Premium only while Stripe retries it.
- Admin: only an admin can give a role, and a person cannot change their own role, plan or billing details.
- Other people's rows: every table has row security on. Friends, plans, albums, notifications and saves are limited to who may see them. Shared plan and trip links leave out account and device numbers.
- Keys: none in the app's files or in the built website. The AI service gets post text and screenshots only, never keys.
- Private photos: albums and unchecked review photos are in closed storage.

## Fixed on this branch
- Signing out on the website left that person's browser notifications on. See lib/signOut.test.ts.

## To decide or do (most serious first)
See the report given to the founder on 29 December 2026.
