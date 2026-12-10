-- Removes saved plans and every event's info text. Back up first.
DROP TABLE IF EXISTS public.plan_saves;
ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS plans_event_info_length;
ALTER TABLE public.plans DROP COLUMN IF EXISTS event_info;
