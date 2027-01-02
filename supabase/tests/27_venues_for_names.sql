\set QUIET on
SET client_min_messages TO notice;

-- Our venues checked for the names the AI read (20261203150000).

BEGIN;
SELECT rep('N1 generic words are dropped from names',
  public.venue_name_key('Miracle Supermarkets') = 'miracle'
  AND public.venue_name_key('Miracle Market') = 'miracle'
  AND public.venue_name_key('Gong Grocer Asian Supermarket') = 'gong'
  AND public.venue_name_key('Kim’s Korean Deli') = 'kims');
SELECT rep('N2 a name of only generic words has no key',
  public.venue_name_key('Pizzeria') = '' AND public.venue_name_key('The Thai Kitchen') = '');
SELECT rep('N3 a name without its own suburb',
  public.venue_branch_key('Brewtown Newtown', 'Newtown') = 'brewtown'
  AND public.venue_branch_key('Sample Coffee – Marrickville', 'Marrickville') = 'sample'
  AND public.venue_branch_key('Newtown', 'Newtown') = '');
SELECT rep('N4 a place without numbers, states or city names',
  public.venue_place_key('16-18 Quay Street, Haymarket NSW 2000') = 'quay st haymarket'
  AND public.venue_place_key('Sydney NSW 2000, Australia') = ''
  AND public.venue_place_key('') = '');

-- Google-confirmed venues: Harmony Mart, Westwood, Brewtown Newtown, and two Dulcet Cafe branches.
DO $$
DECLARE
  a uuid := '27000000-0000-4000-8000-0000000000a1';
BEGIN
  PERFORM set_config('test.harmony', (public.save_verified_venue(a,
    '{"google_place_id":"ChIJ27harmony0001","name":"Harmony Mart","address":"16-18 Quay St, Haymarket NSW 2000","suburb":"Haymarket","lat":-33.88,"lon":151.20,"category":"food"}',
    '{"link":"https://www.instagram.com/reel/Harmony1/"}')).venue_id::text, true);
  PERFORM set_config('test.westwood', (public.save_verified_venue(a,
    '{"google_place_id":"ChIJ27westwood0001","name":"Westwood","address":"245 Australia St, Newtown NSW 2042","suburb":"Newtown","lat":-33.89,"lon":151.18,"category":"food"}',
    '{"link":"https://www.instagram.com/reel/Westwood1/"}')).venue_id::text, true);
  PERFORM set_config('test.brewtown', (public.save_verified_venue(a,
    '{"google_place_id":"ChIJ27brewtown0001","name":"Brewtown Newtown","address":"6-8 O''Connell St, Newtown NSW 2042","suburb":"Newtown","lat":-33.89,"lon":151.18,"category":"food"}',
    '{"link":"https://www.instagram.com/reel/Brewtown1/"}')).venue_id::text, true);
  PERFORM public.save_verified_venue(a,
    '{"google_place_id":"ChIJ27dulcet0001","name":"Dulcet Cafe","address":"Shop 2, 1 George St, Sydney NSW 2000","suburb":"Sydney","lat":-33.86,"lon":151.21,"category":"food"}',
    '{"link":"https://www.instagram.com/reel/Dulcet1/"}');
  PERFORM set_config('test.dulcet_sp', (public.save_verified_venue(a,
    '{"google_place_id":"ChIJ27dulcet0002","name":"Dulcet Cafe St Peters","address":"45 Princes Hwy, St Peters NSW 2044","suburb":"Saint Peters","lat":-33.91,"lon":151.18,"category":"food"}',
    '{"link":"https://www.instagram.com/reel/Dulcet2/"}')).venue_id::text, true);
END $$;

-- Person b, signed in.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '27000000-0000-4000-8000-0000000000b1', true);
DO $$
DECLARE
  found jsonb;
BEGIN
  found := public.venues_for_names('[{"name":"Harmony Mart","address":"Haymarket"}]');
  PERFORM rep('N5 name and suburb find the venue, sure',
    (found->0->>'id')::uuid = current_setting('test.harmony')::uuid AND (found->0->>'sure')::boolean);
  found := public.venues_for_names('[{"name":"harmony mart","address":"16 Quay Street, Sydney"}]');
  PERFORM rep('N6 name and street find the venue, sure',
    (found->0->>'id')::uuid = current_setting('test.harmony')::uuid AND (found->0->>'sure')::boolean);
  found := public.venues_for_names('[{"name":"Westwood","address":""},{"name":"Westwood","address":"Sydney NSW"}]');
  PERFORM rep('N7 no location: the one venue with that name, not sure, offered once',
    (found->0->>'id')::uuid = current_setting('test.westwood')::uuid AND NOT (found->0->>'sure')::boolean
    AND found->1 = 'null'::jsonb);
  found := public.venues_for_names('[{"name":"Westwood","address":"Parramatta NSW 2150"}]');
  PERFORM rep('N8 another location: a branch we do not have', found->0 = 'null'::jsonb);
  found := public.venues_for_names('[{"name":"Brewtown","address":"Newtown"}]');
  PERFORM rep('N9 Google''s suburb in the name does not stop a match',
    (found->0->>'id')::uuid = current_setting('test.brewtown')::uuid);
  found := public.venues_for_names('[{"name":"Dulcet Cafe","address":""}]');
  PERFORM rep('N10 two branches and no location: left to Google', found->0 = 'null'::jsonb);
  found := public.venues_for_names('[{"name":"Dulcet","address":"St Peters"}]');
  PERFORM rep('N11 two branches and a location: that branch',
    (found->0->>'id')::uuid = current_setting('test.dulcet_sp')::uuid AND (found->0->>'sure')::boolean);
  found := public.venues_for_names('[{"name":"Pizzeria","address":""},{"name":"Gong Grocer","address":"World Square"}]');
  PERFORM rep('N12 one answer per venue asked, generic names never match',
    jsonb_array_length(found) = 2 AND found->0 = 'null'::jsonb AND found->1 = 'null'::jsonb);
  found := public.venues_for_names('[{"name":"Harmony Mart","address":"Haymarket"}]');
  PERFORM rep('N13 only public venue details come back',
    NOT (found::text ILIKE '%27000000-0000-4000-8000-0000000000a1%')
    AND (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(found->0) k)
      = ARRAY['address','category','id','lat','lon','name','suburb','sure']);
  PERFORM rep('N14 anything but a list asks nothing',
    public.venues_for_names('{"name":"Westwood"}') = '[]'::jsonb AND public.venues_for_names(NULL) = '[]'::jsonb);
END $$;

RESET ROLE;
SELECT rep('N15 signed-out visitors cannot look up venues',
  NOT has_function_privilege('anon', 'public.venues_for_names(jsonb)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.venues_for_names(jsonb)', 'EXECUTE'));
SELECT rep('N16 the new result columns have safe defaults',
  (SELECT column_default FROM information_schema.columns WHERE table_name = 'ai_save_results' AND column_name = 'from_our_venues') = '0'
  AND (SELECT column_default FROM information_schema.columns WHERE table_name = 'ai_save_results' AND column_name = 'used_web_search') = 'false');
ROLLBACK;
