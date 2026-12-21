\set QUIET on
SET client_min_messages TO notice;

-- Phone notification tokens (20261229120000). 1 and 2 are two accounts.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('47470000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '47@x.com' FROM generate_series(1, 2) n ON CONFLICT DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
SELECT register_push_token('phone-token-aaaaaaaaaaaaaaaaaaaa');
SELECT rep('T1 a person registers their phone', (SELECT count(*) FROM device_push_tokens) = 1);
SELECT rep('T2 nobody writes the table directly',
  pg_temp.try($q$INSERT INTO device_push_tokens (token, user_id) VALUES ('phone-token-bbbbbbbbbbbbbbbbbbbb', '47470000-0000-4000-8000-000000000002')$q$) <> 'ok');
SELECT rep('T3 a short or bad token is refused', pg_temp.try($q$SELECT register_push_token('short')$q$) <> 'ok');
SELECT pg_temp.be(2);
SELECT rep('T4 others cannot see your phone', (SELECT count(*) FROM device_push_tokens) = 0);
SELECT register_push_token('phone-token-aaaaaaaaaaaaaaaaaaaa');
SELECT rep('T5 the phone moves to whoever signs in on it last', (SELECT count(*) FROM device_push_tokens WHERE user_id = pg_temp.u(2)) = 1);
SELECT pg_temp.be(1);
SELECT rep('T6 and the old account no longer has it', (SELECT count(*) FROM device_push_tokens) = 0);
SELECT pg_temp.be(2);
DELETE FROM device_push_tokens WHERE token = 'phone-token-aaaaaaaaaaaaaaaaaaaa';
SELECT rep('T7 you can remove your own phone', (SELECT count(*) FROM device_push_tokens) = 0);
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('T8 signed-out visitors cannot register', pg_temp.try($q$SELECT register_push_token('phone-token-cccccccccccccccccccc')$q$) <> 'ok');
ROLLBACK;
