-- Rollback for 20261224130000_ask_to_join.sql. Roll back 20261225120000_memories.sql first: its list reads open_to_friends.
-- People already let in stay invited.
DROP FUNCTION public.answer_join_request(uuid, uuid, boolean);
DROP FUNCTION public.join_requests(uuid);
DROP FUNCTION public.ask_to_join(uuid);
DROP FUNCTION public.friend_event(uuid);
DROP FUNCTION public.open_friend_event(uuid);
DROP TABLE public.plan_join_requests;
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
     OR NEW.guests_can_invite IS DISTINCT FROM OLD.guests_can_invite
     OR NEW.show_to_friends IS DISTINCT FROM OLD.show_to_friends THEN
    RAISE EXCEPTION 'Only the host can change this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
ALTER TABLE public.plans DROP COLUMN open_to_friends;
