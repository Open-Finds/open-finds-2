\set QUIET on
SET client_min_messages TO notice;

-- Profile photos (20261217120000): people add, list and remove files in their own folder only.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
 ('35350000-0000-4000-8000-000000000001', 'owner35@x.com'),
 ('35350000-0000-4000-8000-000000000002', 'other35@x.com')
ON CONFLICT DO NOTHING;
-- The real platform grants this; row rules decide the rest.
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '35350000-0000-4000-8000-000000000001', true);
INSERT INTO storage.objects (bucket_id, name) VALUES ('profile-photos', '35350000-0000-4000-8000-000000000001/a.jpg');
SELECT rep('F1 a person adds a photo to their own folder',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'profile-photos') = 1);

DO $$
BEGIN
  INSERT INTO storage.objects (bucket_id, name) VALUES ('profile-photos', '35350000-0000-4000-8000-000000000002/a.jpg');
  PERFORM rep('F2 nobody adds a photo to someone else''s folder', false);
EXCEPTION WHEN insufficient_privilege THEN
  PERFORM rep('F2 nobody adds a photo to someone else''s folder', true);
END $$;

SELECT set_config('request.jwt.claim.sub', '35350000-0000-4000-8000-000000000002', true);
SELECT rep('F3 nobody lists someone else''s files',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'profile-photos') = 0);
DELETE FROM storage.objects WHERE bucket_id = 'profile-photos';

SELECT set_config('request.jwt.claim.sub', '35350000-0000-4000-8000-000000000001', true);
SELECT rep('F4 nobody removes someone else''s photo',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'profile-photos') = 1);
DELETE FROM storage.objects WHERE bucket_id = 'profile-photos';
SELECT rep('F5 a person removes their own photo',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'profile-photos') = 0);

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$
BEGIN
  INSERT INTO storage.objects (bucket_id, name) VALUES ('profile-photos', '35350000-0000-4000-8000-000000000001/b.jpg');
  PERFORM rep('F6 a signed-out visitor adds nothing', false);
EXCEPTION WHEN insufficient_privilege THEN
  PERFORM rep('F6 a signed-out visitor adds nothing', true);
END $$;
ROLLBACK;
