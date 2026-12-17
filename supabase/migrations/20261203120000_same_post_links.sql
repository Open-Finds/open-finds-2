/*
# One Instagram post, one link

Instagram shares the same post as `/reel/CODE`, `/reels/CODE`, `/p/CODE` or `/tv/CODE`, sometimes with
the account name in front (`/name/reel/CODE`). `venue_link_key` compared the path as written, so one post
saved from two phones was two different links (seen on staging 2 Dec 2026: Appizza and Metro Brew'In).

- Every Instagram post link now compares as `instagram.com/p/CODE`. The code keeps its case.
- Stored keys are worked out again. Where one save already holds the same post twice, the oldest
  link is kept and the later copy is removed (it is the same post).
- TikTok short links (`vt.tiktok.com/...`) cannot be matched to the full link without opening them,
  so they are unchanged.

Rollback: supabase/rollback/20261203120000_same_post_links.rollback.sql
*/

CREATE OR REPLACE FUNCTION public.venue_link_key(p_link text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  rest text := regexp_replace(split_part(btrim(p_link), '#', 1), '^https?://(www\.|m\.)?', '', 'i');
  host text := lower(split_part(rest, '/', 1));
  path text := substr(rest, char_length(split_part(rest, '/', 1)) + 1);
  code text;
BEGIN
  IF host ~ '(^|\.)(instagram\.com|tiktok\.com)$' THEN
    path := split_part(path, '?', 1);
  END IF;
  IF host ~ '(^|\.)instagram\.com$' THEN
    code := substring(path from '^/(?:[A-Za-z0-9._]+/)?(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)/?$');
    IF code IS NOT NULL THEN
      RETURN 'instagram.com/p/' || code;
    END IF;
  END IF;
  RETURN host || rtrim(path, '/');
END;
$$;

-- The same post twice in one save: keep the oldest link.
DELETE FROM public.saved_venue_links l
USING public.saved_venue_links older
WHERE older.saved_venue_id = l.saved_venue_id
  AND public.venue_link_key(older.link) = public.venue_link_key(l.link)
  AND (older.created_at, older.id) < (l.created_at, l.id);

-- Work the stored keys out again. Links are never edited, so the guard that refuses edits
-- is paused for this one rewrite (the link itself does not change).
ALTER TABLE public.saved_venue_links DISABLE TRIGGER saved_venue_links_guard;
UPDATE public.saved_venue_links SET link = link;
ALTER TABLE public.saved_venue_links ENABLE TRIGGER saved_venue_links_guard;
