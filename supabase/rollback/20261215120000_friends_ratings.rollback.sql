-- Undo 20261215120000_friends_ratings. Ratings are kept; only which ones were shared is lost.
-- This also reopens the hole where a requester can accept their own friend request.
DROP FUNCTION IF EXISTS public.friends_ratings(uuid);
DROP TRIGGER IF EXISTS friendships_lock_people ON public.friendships;
DROP FUNCTION IF EXISTS public.lock_friendship_people();
DROP POLICY IF EXISTS insert_own_friendships ON public.friendships;
CREATE POLICY insert_own_friendships ON public.friendships FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requester_id);
DROP POLICY IF EXISTS update_own_friendships ON public.friendships;
CREATE POLICY update_own_friendships ON public.friendships FOR UPDATE TO authenticated
  USING (auth.uid() = addressee_id OR auth.uid() = requester_id)
  WITH CHECK (auth.uid() = addressee_id OR auth.uid() = requester_id);
ALTER TABLE public.saved_venues DROP COLUMN IF EXISTS rating_shared;
