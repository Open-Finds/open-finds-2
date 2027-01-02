-- Rollback for 20270102120000_free_days.sql. The days people shared are lost; bell notices already sent stay.
DROP FUNCTION public.set_free_day_keen(uuid, boolean);
DROP FUNCTION public.remove_free_day(uuid);
DROP FUNCTION public.save_free_day(date, text, text);
DROP FUNCTION public.friends_free();
DROP TABLE public.free_day_replies;
DROP TABLE public.free_days;
