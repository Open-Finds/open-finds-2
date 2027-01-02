\set QUIET on
SET client_min_messages TO notice;

-- "Switch branch" on a venue's page (20261231120000).
BEGIN;
INSERT INTO public.venues (id, google_place_id, name, address, lat, lon, category, verification, verified_at)
SELECT ('49490000-0000-4000-8000-00000000000' || n)::uuid, 'ChIJ49branch000' || n, name, address, -33.9, 151.1, 'dessert', ver, now()
FROM (VALUES
  (1, 'Makkee Dessert Bar Burwood', '1 Burwood Rd, Burwood NSW 2134', 'google_verified'),
  (2, 'Makkee Dessert Bar Haymarket', '9 Dixon St, Haymarket NSW 2000', 'google_verified'),
  (3, 'Makkee Dessert Bar Eastwood', '5 Rowe St, Eastwood NSW 2122', 'unverified'),
  (4, 'Makkee Dessert Bar Hurstville', '2 Forest Rd, Hurstville NSW 2220', 'google_verified'),
  (5, 'Other Dessert Bar', '3 Burwood Rd, Burwood NSW 2134', 'google_verified'),
  (6, '100% Dessert_Bar', '4 A St, Sydney NSW 2000', 'google_verified')) t(n, name, address, ver);
-- Hurstville is saved by nobody.
INSERT INTO public.saved_venues (id, name, address, type, user_id, venue_id, personal_note)
SELECT ('49491111-0000-4000-8000-00000000000' || right(id::text, 1))::uuid, name, address, 'dessert', '49494949-0000-0000-0000-000000000001', id, 'secret'
FROM public.venues WHERE id::text LIKE '49490000-%' AND name NOT LIKE '%Hurstville';

SET LOCAL ROLE anon;
SELECT rep('B1 the other saved, verified branches of the chain, not the page''s own venue',
  (SELECT array_agg(name ORDER BY name) FROM public.venue_branches('49491111-0000-4000-8000-000000000001', ARRAY['makkee', 'dessert', 'bar']))
    = ARRAY['Makkee Dessert Bar Haymarket']);
SELECT rep('B2 the shared venue''s own id leaves itself out too',
  (SELECT array_agg(name) FROM public.venue_branches('49490000-0000-4000-8000-000000000002', ARRAY['makkee'])) = ARRAY['Makkee Dessert Bar Burwood']);
SELECT rep('B3 never who saved it, or their note',
  (SELECT bool_and(link IS NULL AND NOT is_mine) FROM public.venue_branches(gen_random_uuid(), ARRAY['makkee'])));
SELECT rep('B4 wildcards are only letters', NOT EXISTS (SELECT 1 FROM public.venue_branches(gen_random_uuid(), ARRAY['%%%']))
  AND (SELECT count(*) FROM public.venue_branches(gen_random_uuid(), ARRAY['100%', 'dessert_bar'])) = 1);
SELECT rep('B5 no usable words, nothing', NOT EXISTS (SELECT 1 FROM public.venue_branches(gen_random_uuid(), ARRAY['ab']))
  AND NOT EXISTS (SELECT 1 FROM public.venue_branches(gen_random_uuid(), NULL)));
ROLLBACK;
