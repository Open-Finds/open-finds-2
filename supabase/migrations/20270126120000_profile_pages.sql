/*
# You as a profile, and a friend's page

Founder-approved 2 Jan 2027 (mock-up "You as a profile").

## profile_pages
One row a person: a line about them and up to three of their saved places, in order. RLS: everyone reads and writes only their
own row, so the app needs no function to save it. Ids of somebody else's places do nothing: they are only ever looked up
together with the owner. A place that is deleted, or hidden from friends, drops out by itself.

## friend_page(person)
The line and the three places, for that person and their accepted friends; null for everyone else. Places come without notes,
links or ratings. SECURITY DEFINER because a friend's places are not readable from the table.

## people_from_plans()
Who I have been on a plan with, and its name: both going, or hosting, not cancelled, from a year ago on. It gives a name the
guest list already shows them, never a username. SECURITY DEFINER because answers are not all readable from the table.

Both are read-only and answer only for the person asking, so no rate limit.
Rollback: supabase/rollback/20270126120000_profile_pages.rollback.sql
*/

CREATE TABLE public.profile_pages (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 80),
  top_places uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(top_places) <= 3 AND array_position(top_places, NULL) IS NULL)
);
ALTER TABLE public.profile_pages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_pages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profile_pages TO authenticated;
CREATE POLICY select_own_profile_page ON public.profile_pages FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY insert_own_profile_page ON public.profile_pages FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY update_own_profile_page ON public.profile_pages FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE FUNCTION public.friend_page(p_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'bio', COALESCE((SELECT g.bio FROM public.profile_pages g WHERE g.user_id = p_user), ''),
    'top', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'address', v.address, 'type', v.type, 'lat', v.lat, 'lon', v.lon,
               'tags', v.tags, 'photo_url', v.photo_url) ORDER BY t.place)
        FROM public.profile_pages g
        CROSS JOIN LATERAL unnest(g.top_places) WITH ORDINALITY t(id, place)
        JOIN public.saved_venues v ON v.id = t.id AND v.user_id = p_user::text AND NOT v.activity_hidden
       WHERE g.user_id = p_user), '[]'))
   WHERE p_user = auth.uid() OR public.are_friends(p_user, auth.uid());
$$;

CREATE FUNCTION public.people_from_plans()
RETURNS TABLE (user_id uuid, display_name text, plans text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH going AS (
    SELECT p.id, p.title, p.date, p.owner_id AS person FROM public.plans p WHERE p.owner_id IS NOT NULL AND NOT p.canceled AND p.date >= current_date - 365
    UNION
    SELECT p.id, p.title, p.date, r.auth_uid FROM public.rsvps r JOIN public.plans p ON p.id = r.plan_id
     WHERE r.auth_uid IS NOT NULL AND r.status = 'in' AND NOT p.canceled AND p.date >= current_date - 365
  ), mine AS (SELECT g.id FROM going g WHERE g.person = auth.uid())
  SELECT g.person, COALESCE(u.display_name::text, 'Someone'), (array_agg(g.title ORDER BY g.date DESC, g.id))[1:3]
    FROM going g JOIN public.profiles u ON u.id = g.person
   WHERE g.id IN (SELECT m.id FROM mine m) AND g.person <> auth.uid()
   GROUP BY g.person, u.display_name
   ORDER BY max(g.date) DESC, g.person
   LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.friend_page(uuid), public.people_from_plans() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.friend_page(uuid), public.people_from_plans() TO authenticated;
