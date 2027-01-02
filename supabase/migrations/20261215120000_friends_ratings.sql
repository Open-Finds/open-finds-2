/*
# Friends can see each other's venue ratings

Founder-approved 15 Dec 2026: a rating is private, except to accepted friends. There is no public score.

## saved_venues.rating_shared
False for every rating that exists today: they were given under "Only you can see this", so they stay
private until their owner rates again or chooses to share. The app sets it with each new rating.

## friends_ratings(id)
The caller's accepted friends' shared ratings for one place. `id` is a saved venue or a shared venue
(venues.id), as on the venue page. Two saves are the same place when they link to the same shared
venue, or have the same name and address (many older saves have no link).
SECURITY DEFINER because nobody can read another person's saved_venues. Only the friend's name and
score come back: never notes, links, visits, or that a friend saved it without rating it.
Read-only and cheap, so no rate limit (repository rule).

## friendships: only the person asked can accept
The old policies let a requester insert a friendship already 'accepted', or accept their own request,
so anyone could make themselves anyone's friend. That now would show them ratings, and already let
them share collections and be made co-host. A request now starts 'pending', only its addressee can
answer it, and the two people on it can never be changed.

Rollback: supabase/rollback/20261215120000_friends_ratings.rollback.sql
*/

ALTER TABLE public.saved_venues ADD COLUMN rating_shared boolean NOT NULL DEFAULT false;

DROP POLICY IF EXISTS insert_own_friendships ON public.friendships;
CREATE POLICY insert_own_friendships ON public.friendships FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requester_id AND status = 'pending');

DROP POLICY IF EXISTS update_own_friendships ON public.friendships;
CREATE POLICY update_own_friendships ON public.friendships FOR UPDATE TO authenticated
  USING (auth.uid() = addressee_id) WITH CHECK (auth.uid() = addressee_id);

-- A policy cannot compare old and new rows, so a trigger keeps the pair fixed. Without it, an addressee
-- could swap in someone else as the requester and accept on their behalf.
CREATE FUNCTION public.lock_friendship_people() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.requester_id <> OLD.requester_id OR NEW.addressee_id <> OLD.addressee_id THEN
    RAISE EXCEPTION 'The people in a friend request cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.lock_friendship_people() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER friendships_lock_people BEFORE UPDATE ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.lock_friendship_people();

CREATE FUNCTION public.friends_ratings(p_id uuid)
RETURNS TABLE (user_id uuid, display_name text, rating smallint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH place AS (
    SELECT s.venue_id, lower(btrim(s.name)) AS name, lower(btrim(s.address)) AS address
      FROM public.saved_venues s WHERE s.id = p_id
    UNION ALL
    SELECT v.id, lower(btrim(v.name)), lower(btrim(v.address))
      FROM public.venues v WHERE v.id = p_id
    LIMIT 1
  ), friend AS (
    SELECT CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END AS id
      FROM public.friendships f
     WHERE f.status = 'accepted' AND auth.uid() IN (f.requester_id, f.addressee_id)
  )
  SELECT r.id, r.display_name, r.rating
  FROM (
    SELECT DISTINCT ON (friend.id) friend.id, p.display_name::text AS display_name, s.rating
      FROM friend
      JOIN public.saved_venues s ON s.user_id = friend.id::text
      JOIN public.profiles p ON p.id = friend.id
     CROSS JOIN place
     WHERE s.rating IS NOT NULL AND s.rating_shared
       AND (s.venue_id = place.venue_id
         OR (lower(btrim(s.name)) = place.name AND lower(btrim(s.address)) = place.address AND place.address <> ''))
     ORDER BY friend.id, s.created_at DESC
  ) r
  ORDER BY r.rating DESC, r.display_name
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.friends_ratings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.friends_ratings(uuid) TO authenticated;
