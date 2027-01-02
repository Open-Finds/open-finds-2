/*
# Editing a comment (founder, 25 Dec 2026: "Can edit past comments")

- friend_post_comments.edited_at: when it was last changed; nobody can write it directly.
- edit_friend_comment(comment, words): my own, while I can still see the post. The table's rule on length holds.
  SECURITY DEFINER because the table has no UPDATE for anyone; it checks who is asking. Nobody is notified again,
  and a report keeps the words as they were when it was made.
- post_comments and photo_comments also say whether a comment was edited. Everything else about them is as it was,
  and older apps ignore the new column.

Rollback: supabase/rollback/20270107120000_edit_comments.rollback.sql
*/

ALTER TABLE public.friend_post_comments ADD COLUMN edited_at timestamptz;

CREATE FUNCTION public.edit_friend_comment(p_comment_id uuid, p_body text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.friend_post_comments c SET body = btrim(p_body), edited_at = now()
   WHERE c.id = p_comment_id AND c.user_id = auth.uid() AND public.can_see_friend_post(c.post_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'That comment is no longer there' USING ERRCODE = 'P0002'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.edit_friend_comment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_friend_comment(uuid, text) TO authenticated;

DROP FUNCTION public.post_comments(uuid);
DROP FUNCTION public.photo_comments(uuid);

CREATE FUNCTION public.post_comments(p_post_id uuid)
RETURNS TABLE (id uuid, user_id uuid, display_name text, body text, created_at timestamptz, is_own boolean, can_delete boolean, edited boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT c.id, c.user_id, COALESCE(u.display_name::text, 'A friend'), c.body, c.created_at,
           c.user_id = auth.uid(), auth.uid() IN (c.user_id, p.user_id), c.edited_at IS NOT NULL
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
RETURNS TABLE (id uuid, user_id uuid, display_name text, body text, created_at timestamptz, is_own boolean, can_delete boolean, edited boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT c.id, c.user_id, COALESCE(u.display_name::text, 'A friend'), c.body, c.created_at,
           c.user_id = auth.uid(), auth.uid() IN (c.user_id, p.user_id), c.edited_at IS NOT NULL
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
