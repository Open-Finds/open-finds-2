\set QUIET on
SET client_min_messages TO notice;

-- Short venue links and Google's id for a venue (20270123120000).
BEGIN;
INSERT INTO public.venues (id, google_place_id, name, address, lat, lon, category, verification, verified_at)
SELECT ('70700000-0000-4000-8000-00000000000' || n)::uuid, 'ChIJ70short0000' || n, name, address, -33, 151.2, 'food', 'google_verified', now()
FROM (VALUES (1, 'Seoul BBQ', '1 A St, Sydney NSW 2000'), (2, '5 Home St', '5 Home St, Sydney NSW 2000')) t(n, name, address);
\set v '''70700000-0000-4000-8000-000000000001'''
\set reel '''https://www.instagram.com/reel/abc'''

SET LOCAL ROLE anon;
SELECT rep('L1 anyone can share: a code, the same one each time', public.short_place_link(:v) ~ '^[a-hjkmnp-z2-9]{5}$' AND public.short_place_link(:v) = public.short_place_link(:v));
SELECT rep('L2 signed out, a new post is left out', public.short_place_link(:v, :reel) = public.short_place_link(:v));
SELECT rep('L3 a street address or unknown place has no link or Google id', public.short_place_link('70700000-0000-4000-8000-000000000002') IS NULL
  AND public.google_place_id_of('70700000-0000-4000-8000-000000000002') IS NULL AND public.short_place_link(gen_random_uuid()) IS NULL);
SELECT rep('L4 Google id', public.google_place_id_of(:v) = 'ChIJ70short00001');
SELECT rep('L5 an unknown code opens nothing', NOT EXISTS (SELECT 1 FROM public.open_place_link('zzzzz')));
SELECT rep('L6 the table is closed', NOT has_table_privilege('anon', 'public.place_links', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.place_links', 'INSERT'));
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"sub":"70707070-0000-0000-0000-000000000001","role":"authenticated"}', true) IS NOT NULL AS x \gset
SELECT set_config('request.jwt.claim.sub', '70707070-0000-0000-0000-000000000001', true) IS NOT NULL AS x \gset
SET LOCAL ROLE authenticated;
-- Made first: a read in the same statement would not see it yet.
SELECT public.short_place_link(:v, :reel) AS code \gset
SELECT rep('L7 signed in, the post gets its own code and comes back', (SELECT post FROM public.open_place_link(:'code')) = :reel
  AND public.short_place_link(:v, :reel) <> public.short_place_link(:v));
SELECT rep('L8 any other address is left out', public.short_place_link(:v, 'https://evil.example/x') = public.short_place_link(:v));
SELECT count(public.short_place_link(:v, 'https://www.instagram.com/reel/n' || g)) AS x FROM generate_series(1, 60) g \gset
RESET ROLE;
SELECT rep('L9 fifty at most for a venue', (SELECT count(*) FROM public.place_links WHERE venue_id = :v) = 50);
DELETE FROM public.venues WHERE id = :v;
SELECT rep('L10 they go with the venue', NOT EXISTS (SELECT 1 FROM public.place_links WHERE venue_id = :v));
ROLLBACK;
