-- Comments can only be added and deleted again. Edited words stay as they are.
DROP FUNCTION IF EXISTS public.edit_friend_comment(uuid, text);
DROP FUNCTION public.post_comments(uuid);
DROP FUNCTION public.photo_comments(uuid);

CREATE FUNCTION public.post_comments(p_post_id uuid)
RETURNS TABLE (id uuid, user_id uuid, display_name text, body text, created_at timestamptz, is_own boolean, can_delete boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT c.id, c.user_id, COALESCE(u.display_name::text, 'A friend'), c.body, c.created_at,
           c.user_id = auth.uid(), auth.uid() IN (c.user_id, p.user_id)
      FROM public.friend_post_comments c
      JOIN public.friend_posts p ON p.id = c.post_id
      LEFT JOIN public.profiles u ON u.id = c.user_id
     WHERE c.post_id = p_post_id AND c.photo_id IS NULL AND public.can_see_friend_post(p_post_id)
       AND (c.user_id = p.user_id OR public.are_friends(p.user_id, c.user_id))
       AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())
     ORDER BY c.created_at DESC, c.id DESC LIMIT 200) newest
   ORDER BY 5, 1;
$$;

CREATE FUNCTION public.photo_comments(p_photo_id uuid)
RETURNS TABLE (id uuid, user_id uuid, display_name text, body text, created_at timestamptz, is_own boolean, can_delete boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT c.id, c.user_id, COALESCE(u.display_name::text, 'A friend'), c.body, c.created_at,
           c.user_id = auth.uid(), auth.uid() IN (c.user_id, p.user_id)
      FROM public.friend_post_comments c
      JOIN public.memory_photos ph ON ph.id = c.photo_id
      JOIN public.friend_posts p ON p.id = c.post_id
      LEFT JOIN public.profiles u ON u.id = c.user_id
     WHERE c.photo_id = p_photo_id AND public.can_see_friend_post(p.id) AND public.in_memory(p.id, p.user_id, ph.user_id)
       AND (c.user_id = p.user_id OR public.are_friends(p.user_id, c.user_id))
       AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())
     ORDER BY c.created_at DESC, c.id DESC LIMIT 200) newest
   ORDER BY 5, 1;
$$;
REVOKE ALL ON FUNCTION public.post_comments(uuid), public.photo_comments(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_comments(uuid), public.photo_comments(uuid) TO authenticated;
ALTER TABLE public.friend_post_comments DROP COLUMN IF EXISTS edited_at;
