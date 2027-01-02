-- Takes away the line about each person and their top three. Their saved places stay.
DROP FUNCTION IF EXISTS public.people_from_plans();
DROP FUNCTION IF EXISTS public.friend_page(uuid);
DROP TABLE IF EXISTS public.profile_pages;
