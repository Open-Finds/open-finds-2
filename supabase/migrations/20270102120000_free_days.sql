/*
# "I'm free this day, want to catch up?" (founder, 25 Dec 2026)

Someone tells their friends they are free on a day; friends answer "I'm keen".

## Tables
- free_days: one per person and day, with a part of the day and a few words.
- free_day_replies: who is keen.
RLS is on with no policies and no grants: everything goes through the functions below, which use auth.uid().

## Functions (SECURITY DEFINER because the tables are closed; each checks friendship itself)
- friends_free(): mine and my friends', from yesterday on (the phone hides a day that is over where it is).
  Only the person who is free reads WHO is keen; everyone else gets a number, because keen people may be strangers to them.
- save_free_day(day, part, note): adds or changes mine. Up to 60 days ahead.
- remove_free_day(id): mine only.
- set_free_day_keen(id, keen): friends only. Tells the person once, in the bell (notification type free_keen, which
  notification_category() doesn't know, so phones don't buzz).

Rollback: supabase/rollback/20270102120000_free_days.rollback.sql
*/

CREATE TABLE public.free_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  part text NOT NULL DEFAULT 'any' CHECK (part IN ('any', 'morning', 'afternoon', 'evening')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, day)
);
CREATE TABLE public.free_day_replies (
  free_day_id uuid NOT NULL REFERENCES public.free_days(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (free_day_id, user_id)
);
CREATE INDEX free_day_replies_user ON public.free_day_replies (user_id);
ALTER TABLE public.free_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.free_day_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.free_days, public.free_day_replies FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.friends_free()
RETURNS TABLE (id uuid, user_id uuid, display_name text, day date, part text, note text, created_at timestamptz,
  is_own boolean, is_keen boolean, keen_count integer, keen jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH person AS (
    SELECT auth.uid() AS id WHERE auth.uid() IS NOT NULL
    UNION
    SELECT CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END
      FROM public.friendships f WHERE f.status = 'accepted' AND auth.uid() IN (f.requester_id, f.addressee_id)
  )
  SELECT d.id, d.user_id, COALESCE(u.display_name::text, 'A friend'), d.day, d.part, d.note, d.created_at,
         d.user_id = auth.uid(),
         EXISTS (SELECT 1 FROM public.free_day_replies r WHERE r.free_day_id = d.id AND r.user_id = auth.uid()),
         -- Someone who is no longer a friend no longer counts.
         (SELECT count(*)::integer FROM public.free_day_replies r WHERE r.free_day_id = d.id AND public.are_friends(d.user_id, r.user_id)),
         CASE WHEN d.user_id = auth.uid() THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', r.user_id, 'name', COALESCE(k.display_name::text, 'A friend')) ORDER BY r.created_at, r.user_id)
            FROM public.free_day_replies r LEFT JOIN public.profiles k ON k.id = r.user_id
           WHERE r.free_day_id = d.id AND public.are_friends(d.user_id, r.user_id)), '[]') ELSE '[]' END
    FROM person
    JOIN public.free_days d ON d.user_id = person.id
    LEFT JOIN public.profiles u ON u.id = d.user_id
   WHERE d.day >= (now() AT TIME ZONE 'Australia/Sydney')::date - 1
   ORDER BY d.day, d.created_at, d.id
   LIMIT 200;
$$;

CREATE FUNCTION public.save_free_day(p_day date, p_part text, p_note text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_today date := (now() AT TIME ZONE 'Australia/Sydney')::date; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  -- A day either side: the phone may be in another time zone.
  IF p_day IS NULL OR p_day < v_today - 1 OR p_day > v_today + 61 THEN
    RAISE EXCEPTION 'Pick a day in the next two months.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.free_days (user_id, day, part, note)
  VALUES (auth.uid(), p_day, COALESCE(p_part, 'any'), btrim(COALESCE(p_note, '')))
  ON CONFLICT (user_id, day) DO UPDATE SET part = EXCLUDED.part, note = EXCLUDED.note
  RETURNING free_days.id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION public.remove_free_day(p_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.free_days d WHERE d.id = p_id AND d.user_id = auth.uid();
$$;

CREATE FUNCTION public.set_free_day_keen(p_id uuid, p_keen boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.free_days; v_name text;
BEGIN
  IF p_keen IS NOT TRUE THEN
    DELETE FROM public.free_day_replies r WHERE r.free_day_id = p_id AND r.user_id = auth.uid();
    RETURN;
  END IF;
  SELECT * INTO d FROM public.free_days x WHERE x.id = p_id AND x.day >= (now() AT TIME ZONE 'Australia/Sydney')::date - 1;
  -- The same words whether it is gone or was never theirs to see.
  IF d.id IS NULL OR auth.uid() IS NULL OR d.user_id = auth.uid() OR public.are_friends(d.user_id, auth.uid()) IS NOT TRUE THEN
    RAISE EXCEPTION 'That day is no longer there' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.free_day_replies (free_day_id, user_id) VALUES (d.id, auth.uid()) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  -- Changing their mind and back again tells them once.
  IF EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = d.user_id AND n.type = 'free_keen'
       AND n.data->>'free_day_id' = d.id::text AND n.data->>'from_user_id' = auth.uid()::text) THEN RETURN; END IF;
  SELECT u.display_name INTO v_name FROM public.profiles u WHERE u.id = auth.uid();
  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (d.user_id, 'free_keen', COALESCE(v_name, 'A friend') || ' is keen to catch up', 'On ' || to_char(d.day, 'FMDay FMDD FMMonth') || '. Make a plan together.',
    jsonb_build_object('type', 'free_keen', 'free_day_id', d.id, 'from_user_id', auth.uid(), 'url', '/#/'));
END $$;

REVOKE ALL ON FUNCTION public.friends_free() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_free_day(date, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_free_day(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_free_day_keen(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.friends_free() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_free_day(date, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_free_day(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_free_day_keen(uuid, boolean) TO authenticated;
