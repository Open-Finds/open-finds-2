-- Rollback for 20261220120000_discover_feed.sql. Posts and reports are deleted: export them first if they matter.
DROP FUNCTION IF EXISTS public.discover_feed(timestamptz, uuid, integer);
DROP FUNCTION IF EXISTS public.report_friend_post(uuid);
DROP FUNCTION IF EXISTS public.admin_resolve_post_report(uuid, boolean);
CREATE OR REPLACE FUNCTION public.guard_cohost_plan_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF public.app_is_owner(OLD.owner_id, OLD.user_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.canceled IS DISTINCT FROM OLD.canceled
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.host_name IS DISTINCT FROM OLD.host_name
     OR NEW.share_link IS DISTINCT FROM OLD.share_link
     OR NEW.trip_id IS DISTINCT FROM OLD.trip_id
     OR NEW.day_number IS DISTINCT FROM OLD.day_number
     OR NEW.guests_can_invite IS DISTINCT FROM OLD.guests_can_invite THEN
    RAISE EXCEPTION 'Only the host can change this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE public.plans DROP COLUMN IF EXISTS show_to_friends;
DROP TABLE IF EXISTS public.friend_post_reports;
DROP TABLE IF EXISTS public.friend_posts;
DROP FUNCTION IF EXISTS public.limit_friend_posts();
