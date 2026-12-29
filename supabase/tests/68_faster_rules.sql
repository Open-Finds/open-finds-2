\set QUIET on
SET client_min_messages TO notice;

-- Faster rules (20270121120000): every person can read, change and delete exactly what they could before.
BEGIN;
INSERT INTO auth.users (id, email) SELECT ('68680000-0000-4000-8000-00000000000' || n)::uuid, 'u68' || n || '@x.com' FROM generate_series(1, 4) n;
INSERT INTO profiles (id, display_name) SELECT ('68680000-0000-4000-8000-00000000000' || n)::uuid, 'Person ' || n FROM generate_series(1, 4) n ON CONFLICT (id) DO UPDATE SET display_name = excluded.display_name;
UPDATE profiles SET role = 'admin' WHERE id = '68680000-0000-4000-8000-000000000004';
INSERT INTO friendships (requester_id, addressee_id, status) VALUES ('68680000-0000-4000-8000-000000000001', '68680000-0000-4000-8000-000000000002', 'accepted');
INSERT INTO saved_venues (name, address, type, user_id) SELECT 'Cafe ' || n, n || ' Test St', 'food', '68680000-0000-4000-8000-00000000000' || n FROM generate_series(1, 3) n;
INSERT INTO collections (id, name, user_id) VALUES ('68680000-0000-4000-8000-0000000000c1', 'Mine', '68680000-0000-4000-8000-000000000001');
INSERT INTO collection_members (collection_id, user_id, added_by) VALUES ('68680000-0000-4000-8000-0000000000c1', '68680000-0000-4000-8000-000000000002', '68680000-0000-4000-8000-000000000001');
INSERT INTO plans (id, title, host_name, date, status, user_id, owner_id) VALUES ('68680000-0000-4000-8000-0000000000a1', 'Dinner', 'Person 1', '2098-01-05', 'active', 'd1', '68680000-0000-4000-8000-000000000001');
INSERT INTO plan_invites (plan_id, invited_user_id, invited_by) VALUES ('68680000-0000-4000-8000-0000000000a1', '68680000-0000-4000-8000-000000000002', '68680000-0000-4000-8000-000000000001');
INSERT INTO plan_cohosts (plan_id, user_id, added_by) VALUES ('68680000-0000-4000-8000-0000000000a1', '68680000-0000-4000-8000-000000000002', '68680000-0000-4000-8000-000000000001');
INSERT INTO venue_partners (business_name, address, type, contact_name, contact_email, owner_id) VALUES ('Bar', '1 St', 'bar', 'C', 'c@x.com', '68680000-0000-4000-8000-000000000003');

/* What each person can read, change and delete in every table, as one long text. A refusal and "nothing" are the same answer. */
CREATE FUNCTION pg_temp.answers() RETURNS text LANGUAGE plpgsql AS $$
DECLARE t record; who text; out text := ''; got text; n bigint;
BEGIN
  FOREACH who IN ARRAY ARRAY['68680000-0000-4000-8000-000000000001', '68680000-0000-4000-8000-000000000002', '68680000-0000-4000-8000-000000000003', '68680000-0000-4000-8000-000000000004', ''] LOOP
    PERFORM set_config('request.jwt.claim.sub', who, true);
    FOR t IN SELECT c.relname, (SELECT quote_ident(a.attname) FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY a.attnum LIMIT 1) AS col
               FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' ORDER BY 1 LOOP
      PERFORM set_config('role', CASE WHEN who = '' THEN 'anon' ELSE 'authenticated' END, true);
      BEGIN EXECUTE format('SELECT md5(COALESCE(string_agg(x::text, '','' ORDER BY x::text), '''')) FROM public.%I x', t.relname) INTO got; EXCEPTION WHEN insufficient_privilege THEN got := md5(''); WHEN OTHERS THEN got := SQLERRM; END;
      out := out || who || t.relname || got;
      BEGIN EXECUTE format('UPDATE public.%I SET %s = %s', t.relname, t.col, t.col); GET DIAGNOSTICS n = ROW_COUNT; RAISE EXCEPTION 'undo %', n; EXCEPTION WHEN insufficient_privilege THEN out := out || 'u0'; WHEN OTHERS THEN out := out || 'u' || replace(SQLERRM, 'undo ', ''); END;
      BEGIN EXECUTE format('DELETE FROM public.%I', t.relname); GET DIAGNOSTICS n = ROW_COUNT; RAISE EXCEPTION 'undo %', n; EXCEPTION WHEN insufficient_privilege THEN out := out || 'd0'; WHEN OTHERS THEN out := out || 'd' || replace(SQLERRM, 'undo ', ''); END;
      PERFORM set_config('role', 'none', true);
    END LOOP;
  END LOOP;
  RETURN out;
END $$;

CREATE TEMP TABLE seen (step int, answer text);
\i /tmp/mig/20270121120000_faster_rules_and_indexes.sql
INSERT INTO seen SELECT 1, pg_temp.answers();
SELECT rep('FR1 every rule asks once', NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
  AND regexp_replace(COALESCE(qual, '') || COALESCE(with_check, ''), '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '', 'g') ~ '(auth\.uid|is_admin|is_manager|is_staff|app_request_device_id)\(\)'));
-- Back to the wording from before, asked again.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename, policyname, regexp_replace(qual, '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '\1', 'g') u, regexp_replace(with_check, '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '\1', 'g') c FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename) || COALESCE(format(' USING (%s)', r.u), '') || COALESCE(format(' WITH CHECK (%s)', r.c), '');
  END LOOP; END $$;
INSERT INTO seen SELECT 0, pg_temp.answers();
SELECT rep('FR2 the same answers as before', (SELECT count(DISTINCT answer) = 1 AND min(length(answer)) > 1000 FROM seen));
SELECT rep('FR3 the check itself sees rows change', (SELECT answer LIKE '%u1%' FROM seen WHERE step = 0));
SELECT rep('FR4 nobody can empty a table', NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND (has_table_privilege('anon', c.oid, 'TRUNCATE') OR has_table_privilege('authenticated', c.oid, 'TRUNCATE'))));
SELECT rep('FR5 signed out: no people search, no secrets', NOT has_function_privilege('anon', 'search_profiles(text)', 'EXECUTE') AND NOT has_table_privilege('anon', 'app_secrets', 'SELECT') AND NOT has_table_privilege('authenticated', 'app_secrets', 'SELECT')
  AND has_function_privilege('authenticated', 'search_profiles(text)', 'EXECUTE') AND has_function_privilege('anon', 'find_profile_by_username(text)', 'EXECUTE'));
ROLLBACK;
