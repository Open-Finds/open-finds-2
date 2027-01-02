-- Takes the photos off birthdays; the birthdays stay. The files stay in each person's own folder, where only they can read them.
BEGIN;
DROP FUNCTION public.my_birthdays();
CREATE FUNCTION public.my_birthdays()
RETURNS TABLE (id uuid, friend_id uuid, name text, day smallint, month smallint, year smallint, note text, remind text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$ SELECT * FROM public.birthdays_of(auth.uid()) $$;
REVOKE ALL ON FUNCTION public.my_birthdays() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_birthdays() TO authenticated;
ALTER TABLE public.birthdays DROP COLUMN photo;
COMMIT;
