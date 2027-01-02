-- Rolls back 20270114120000_discover_places.sql. No data is touched.
DROP FUNCTION IF EXISTS public.discover_places(double precision, double precision, text[], text[], text, boolean, boolean, double precision, integer, integer);
