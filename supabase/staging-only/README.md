# Staging-only SQL

Not migrations. The supabase CLI and `supabase/tests/run.sh` never run this folder, and nothing here may be applied to production.

| File | What it is |
| --- | --- |
| `staging_provider_ledger.sql` | The spending ledger behind the listed-test-account staging controls (3 tables, 2 functions). Safe to re-run. Matches the live staging project (checked 2026-11-18). Open mode does not use it. |
| `md_settings.sql` | michael-apk only: MD's Settings (Michael's feature toggles and Quick Share layouts), one row per account, own-row RLS. Applied to staging 2026-12-03 and, at the founder's request, live 2026-12-11 (The Unsaved MD uses live data). |

## Rebuilding a staging project
1. Apply `supabase/migrations` in order.
2. Apply `staging_provider_ledger.sql` by hand, on staging only.
3. Do **not** let `20261014120000_review_reminders.sql` schedule its hourly job on staging: it calls the production function URL. The live staging project recorded that migration as `review_reminders__STAGING_NO_CRON` (same version, no schedule). Skip the schedule block when rebuilding.
