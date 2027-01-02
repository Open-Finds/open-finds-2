\set QUIET on
SET client_min_messages TO notice;

-- A photo on a birthday (20270128120000). 1 and 2 are friends, and 2 shares a birthday; 3 is a stranger.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('74740000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/eeeeeeee-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '74@x.com' FROM generate_series(1, 3) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 3) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted');
GRANT SELECT, INSERT ON storage.objects TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(2);
INSERT INTO own_birthday (day, month, shared) VALUES (4, 7, true);
SELECT pg_temp.be(1);
INSERT INTO birthdays (name, day, month) VALUES ('Mum', 3, 5);
SELECT rep('BP1 no photo at first', (SELECT count(*) = 2 AND count(photo) = 0 FROM my_birthdays()));
UPDATE birthdays SET photo = pg_temp.file(1, 1) WHERE name = 'Mum';
INSERT INTO birthdays (friend_id, photo) VALUES (pg_temp.u(2), pg_temp.file(1, 2));
SELECT rep('BP2 mine and a friend''s each have their own', (SELECT string_agg(name || right(photo, 6), ' ' ORDER BY name) FROM my_birthdays()) = 'Mum01.jpg P202.jpg');
SELECT rep('BP3 a photo alone keeps the usual reminders', (SELECT remind = '{week,same}' AND note = '' FROM my_birthdays() WHERE friend_id IS NOT NULL));
SELECT rep('BP4 never another person''s file', pg_temp.try(format('UPDATE birthdays SET photo = %L WHERE name = ''Mum''', pg_temp.file(2, 1))) = '23514');
SELECT rep('BP5 nor an address', pg_temp.try('UPDATE birthdays SET photo = ''https://x.example/a.jpg'' WHERE name = ''Mum''') = '23514');
INSERT INTO storage.objects (bucket_id, name) VALUES ('post-photos', pg_temp.file(1, 2));
SELECT rep('BP6 I can see the file', (SELECT count(*) FROM storage.objects WHERE name = pg_temp.file(1, 2)) = 1);

SELECT pg_temp.be(2);
SELECT rep('BP7 the friend sees neither the photo nor its name', (SELECT count(*) FROM storage.objects WHERE name = pg_temp.file(1, 2)) + (SELECT count(*) FROM birthdays) + (SELECT count(*) FROM my_birthdays()) = 0);
SELECT pg_temp.be(3);
SELECT rep('BP8 nor does a stranger', (SELECT count(*) FROM storage.objects WHERE name = pg_temp.file(1, 2)) + (SELECT count(*) FROM birthdays) + (SELECT count(*) FROM my_birthdays()) = 0);
SELECT pg_temp.be(1);
UPDATE birthdays SET photo = NULL WHERE name = 'Mum';
SELECT rep('BP9 it can be taken off', (SELECT photo IS NULL FROM my_birthdays() WHERE name = 'Mum'));
SET LOCAL ROLE anon;
SELECT rep('BP10 not without an account', pg_temp.try('SELECT * FROM my_birthdays()') = '42501');
ROLLBACK;
