-- Only a new name for the first place is told again. Notices already sent stay.
DROP TRIGGER IF EXISTS trg_notify_places_added ON public.stops;
DROP TRIGGER IF EXISTS trg_notify_places_moved ON public.stops;
DROP TRIGGER IF EXISTS trg_notify_places_removed ON public.stops;
DROP FUNCTION IF EXISTS public.notify_places_change();
DROP FUNCTION IF EXISTS public.places_changed_words(jsonb, jsonb);
DROP FUNCTION IF EXISTS public.names_in_words(text[]);
DROP FUNCTION IF EXISTS public.places_only_in(jsonb, jsonb);
CREATE TRIGGER trg_notify_first_stop_change AFTER UPDATE OF name ON public.stops
  FOR EACH ROW EXECUTE FUNCTION public.notify_first_stop_change();
