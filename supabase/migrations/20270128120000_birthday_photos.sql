/*
# A photo on a birthday (founder, 2 Jan 2027)

- birthdays.photo: one photo for somebody on my calendar, also for a friend who shares their birthday (on my own row for them).
  A file name in the private bucket post-photos, always in my own folder: the storage rules let only me read it, because no post
  has it. Empty for every birthday there is now. Deleting an account already empties that folder.
- my_birthdays(): one more column, photo. Older apps ignore it. birthdays_of(), which the reminders use, is unchanged.

SECURITY DEFINER as before: a friend's day comes from a closed table. Whose calendar it is comes only from auth.uid().

Rollback: supabase/rollback/20270128120000_birthday_photos.rollback.sql
*/

ALTER TABLE public.birthdays ADD COLUMN photo text,
  ADD CONSTRAINT birthdays_own_photo CHECK (photo ~ ('^' || user_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$'));

DROP FUNCTION public.my_birthdays();
CREATE FUNCTION public.my_birthdays()
RETURNS TABLE (id uuid, friend_id uuid, name text, day smallint, month smallint, year smallint, note text, remind text[], photo text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT b.*, mine.photo FROM public.birthdays_of(auth.uid()) b
    LEFT JOIN public.birthdays mine ON mine.user_id = auth.uid() AND (mine.id = b.id OR mine.friend_id = b.friend_id);
$$;
REVOKE ALL ON FUNCTION public.my_birthdays() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_birthdays() TO authenticated;
