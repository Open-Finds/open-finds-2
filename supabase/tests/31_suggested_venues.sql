\set QUIET on
SET client_min_messages TO notice;

-- "You might also like" (20261211120000, 20261211130000).
BEGIN;
INSERT INTO public.venues (id, google_place_id, name, address, lat, lon, category, verification, verified_at)
SELECT ('31310000-0000-4000-8000-00000000000' || n)::uuid, 'ChIJ31suggest000' || n, name, address, lat, 151.2, cat, 'google_verified', now()
FROM (VALUES
  (1, 'Near Cafe', '1 A St, Sydney NSW 2000', -33.001, 'cafe'),
  (2, 'Nearer Cafe', '2 A St, Sydney NSW 2000', -33.0, 'cafe'),
  (3, 'Near Bar', '3 A St, Sydney NSW 2000', -33.0, 'bar'),
  (4, 'Far Cafe', '4 A St, Sydney NSW 2000', -33.5, 'cafe'),
  (7, 'Interstate Cafe', '7 A St, Melbourne VIC 3000', -33.95, 'cafe'),
  (5, '5 Home St', '5 Home St, Sydney NSW 2000', -33.0, 'cafe'),
  (6, 'Unsaved Cafe', '6 A St, Sydney NSW 2000', -33.0, 'cafe')) t(n, name, address, lat, cat);
INSERT INTO public.saved_venues (name, address, type, user_id, venue_id, personal_note, photo_url)
SELECT name, address, 'food', '31313131-0000-0000-0000-000000000001', id, 'secret', 'https://lh3.googleusercontent.com/x'
FROM public.venues WHERE id::text LIKE '31310000-%' AND name <> 'Unsaved Cafe';

SET LOCAL ROLE anon;
SELECT rep('S1 same category, nearest first, however far up to 100 km; no homes, no unsaved places',
  (SELECT array_agg(name) FROM public.suggested_venues(-33.0, 151.2, 'cafe')) = ARRAY['Nearer Cafe', 'Near Cafe', 'Far Cafe']);
SELECT rep('S2 it carries a photo and its category',
  (SELECT photo_url = 'https://lh3.googleusercontent.com/x' AND tags = ARRAY['category:cafe'] AND type = 'food'
     FROM public.suggested_venues(-33.0, 151.2, 'cafe') LIMIT 1));
SELECT rep('S3 no position, nothing', NOT EXISTS (SELECT 1 FROM public.suggested_venues(NULL, NULL, 'cafe')));
SELECT rep('S4 a suggestion has a public page', (SELECT name FROM public.get_public_venue('31310000-0000-4000-8000-000000000002')) = 'Nearer Cafe');
SELECT rep('S5 a street address has none', NOT EXISTS (SELECT 1 FROM public.get_public_venue('31310000-0000-4000-8000-000000000005')));
ROLLBACK;
