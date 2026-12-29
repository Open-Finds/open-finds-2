\set QUIET on
SET client_min_messages TO notice;

-- Photos, likes and comments on friends' posts (20261222120000): friends of the author only.
-- 1 author, 2 friend, 3 another friend of the author (not of 2), 4 stranger, 5 admin.
BEGIN;
INSERT INTO auth.users (id, email) SELECT ('40400000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '40@x.com' FROM generate_series(1, 5) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT ('40400000-0000-4000-8000-00000000000' || n)::uuid, 'P' || n FROM generate_series(1, 5) n
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
UPDATE profiles SET role = 'admin' WHERE id = '40400000-0000-4000-8000-000000000005';
INSERT INTO friendships (requester_id, addressee_id, status) VALUES
 ('40400000-0000-4000-8000-000000000001', '40400000-0000-4000-8000-000000000002', 'accepted'),
 ('40400000-0000-4000-8000-000000000003', '40400000-0000-4000-8000-000000000001', 'accepted'),
 ('40400000-0000-4000-8000-000000000004', '40400000-0000-4000-8000-000000000001', 'pending');
INSERT INTO activity_sharing (user_id, sharing) VALUES ('40400000-0000-4000-8000-000000000001', false);
INSERT INTO saved_venues (name, address, type, user_id) VALUES ('Quiet Bar', '1 A St', 'bar', '40400000-0000-4000-8000-000000000001');
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000001', true);
INSERT INTO storage.objects (bucket_id, name) VALUES ('post-photos', '40400000-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-000000000001.jpg'),
  ('post-photos', '40400000-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-000000000002.jpg');
INSERT INTO friend_posts (body, name, address, type) VALUES ('from an older app', 'Old', '', 'bar');
INSERT INTO friend_posts (body, name, address, type, needs_sharing, photos) VALUES ('new post', 'New', '', 'bar', false, ARRAY['40400000-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-000000000001.jpg']);
DO $$ BEGIN
  INSERT INTO friend_posts (body, name, address, type, photos) VALUES ('x', 'A', '', 'bar', ARRAY['40400000-0000-4000-8000-000000000002/aaaaaaaa-0000-4000-8000-000000000001.jpg']);
  PERFORM rep('P1 a post cannot use someone else''s photo', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('P1 a post cannot use someone else''s photo', true); END $$;
DO $$ BEGIN
  INSERT INTO friend_posts (body, name, address, type, photos) VALUES ('x', 'A', '', 'bar', array_fill('40400000-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-000000000001.jpg'::text, ARRAY[9]));
  PERFORM rep('P2 eight photos at most', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('P2 eight photos at most', true); END $$;
DO $$ BEGIN
  INSERT INTO storage.objects (bucket_id, name) VALUES ('post-photos', '40400000-0000-4000-8000-000000000002/x.jpg');
  PERFORM rep('P3 nobody adds to another folder', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('P3 nobody adds to another folder', true); END $$;

SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000002', true);
SELECT rep('P4 sharing off: a new post shows; older posts and saves stay hidden',
  (SELECT array_agg(body) FROM discover_feed()) = ARRAY['new post']);
SELECT rep('P5 a friend sees the photo in the post, and no other file',
  (SELECT array_agg(name) FROM storage.objects WHERE bucket_id = 'post-photos') = ARRAY['40400000-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-000000000001.jpg']);
DELETE FROM storage.objects WHERE bucket_id = 'post-photos';
SELECT rep('P6 and cannot delete it', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 1);

INSERT INTO friend_post_likes (post_id) SELECT item_id FROM discover_feed();
DELETE FROM friend_post_likes;
INSERT INTO friend_post_likes (post_id) SELECT item_id FROM discover_feed();
INSERT INTO friend_post_comments (post_id, body) SELECT item_id, 'Looks great' FROM discover_feed();
SELECT rep('P7 likes and comments are counted', (SELECT like_count = 1 AND liked AND comment_count = 1 FROM discover_feed()));
DO $$ BEGIN
  INSERT INTO friend_post_comments (post_id, body) SELECT item_id, repeat('x', 301) FROM discover_feed();
  PERFORM rep('P8 300 characters at most', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('P8 300 characters at most', true); END $$;
DO $$ BEGIN
  INSERT INTO friend_post_comments (post_id, user_id, body) SELECT item_id, '40400000-0000-4000-8000-000000000003', 'x' FROM discover_feed();
  PERFORM rep('P9 nobody comments as someone else', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('P9 nobody comments as someone else', true); END $$;

SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000003', true);
SELECT rep('P10 another friend of the author reads the comment, with no right to delete it',
  (SELECT c.display_name = 'P2' AND c.body = 'Looks great' AND NOT c.is_own AND NOT c.can_delete FROM discover_feed() f, post_comments(f.item_id) c));
DELETE FROM friend_post_comments;
SELECT rep('P11 deleting it does nothing', (SELECT comment_count FROM discover_feed()) = 1);
SELECT rep('P12 they see how many likes, not whose', (SELECT count(*) FROM friend_post_likes) = 0 AND (SELECT like_count = 1 AND NOT liked FROM discover_feed()));

-- A stranger who knows every id.
RESET ROLE;
CREATE TEMP TABLE ids ON COMMIT DROP AS SELECT p.id AS post, c.id AS comment FROM friend_posts p JOIN friend_post_comments c ON c.post_id = p.id WHERE p.body = 'new post';
GRANT SELECT ON ids TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000004', true);
SELECT rep('P13 a stranger reads no comments or photos',
  (SELECT count(*) FROM ids, post_comments(ids.post)) = 0 AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 0);
DO $$ BEGIN
  INSERT INTO friend_post_likes (post_id) SELECT post FROM ids;
  PERFORM rep('P14 a stranger cannot like', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('P14 a stranger cannot like', true); END $$;
DO $$ BEGIN
  INSERT INTO friend_post_comments (post_id, body) SELECT post, 'hi' FROM ids;
  PERFORM rep('P15 nor comment', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('P15 nor comment', true); END $$;
DO $$ BEGIN
  PERFORM report_friend_comment(comment) FROM ids;
  PERFORM rep('P16 nor report a comment', false);
EXCEPTION WHEN no_data_found THEN PERFORM rep('P16 nor report a comment', true); END $$;
DO $$ BEGIN
  PERFORM admin_resolve_comment_report(comment, true) FROM ids;
  PERFORM rep('P17 only an admin removes a reported comment', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('P17 only an admin removes a reported comment', true); END $$;

SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000001', true);
SELECT rep('P18 the author is told once about the like, and about the comment',
  (SELECT array_agg(type || ': ' || title ORDER BY type) FROM notifications) = ARRAY['post_comment: P2 commented on your album', 'post_like: P2 liked your album']);
INSERT INTO friend_post_comments (post_id, body) SELECT post, 'Thanks' FROM ids;
SELECT rep('P19 but not about their own', (SELECT count(*) FROM notifications) = 2);

-- Reports
SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000003', true);
SELECT report_friend_comment(comment) FROM ids;
SELECT rep('P20 a reported comment is gone for whoever reported it, in the list and the count',
  (SELECT array_agg(c.body) FROM ids, post_comments(ids.post) c) = ARRAY['Thanks'] AND (SELECT comment_count FROM discover_feed()) = 1);
SELECT rep('P21 and the report is not readable', (SELECT count(*) FROM friend_comment_reports) = 0);
SELECT report_friend_post(post) FROM ids;
SELECT rep('P22 a reported post takes its photo and comments along',
  (SELECT count(*) FROM discover_feed()) = 0 AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 0 AND (SELECT count(*) FROM ids, post_comments(ids.post)) = 0);
SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000005', true);
SELECT rep('P23 the admin sees the reported words and the photo',
  (SELECT body FROM friend_comment_reports) = 'Looks great' AND (SELECT cardinality(photos) FROM friend_post_reports WHERE post_id = (SELECT post FROM ids)) = 1
  AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 1);
SELECT admin_resolve_comment_report(comment, true) FROM ids;
SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000002', true);
SELECT rep('P24 the removed comment is gone for everyone', (SELECT array_agg(c.body) FROM ids, post_comments(ids.post) c) = ARRAY['Thanks']);

-- The author tidies up, and an ended friendship closes everything.
INSERT INTO friend_post_comments (post_id, body) SELECT post, 'Again' FROM ids;
SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000001', true);
DELETE FROM friend_post_comments WHERE body = 'Again';
SELECT rep('P25 the author deletes a friend''s comment on their post', (SELECT count(*) FROM ids, post_comments(ids.post)) = 1);
SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000002', true);
INSERT INTO friend_post_comments (post_id, body) SELECT post, 'Bye' FROM ids;
RESET ROLE;
DELETE FROM friendships WHERE requester_id = '40400000-0000-4000-8000-000000000001' AND addressee_id = '40400000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT rep('P26 no longer friends: no post, photo or comments',
  (SELECT count(*) FROM discover_feed()) = 0 AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 0 AND (SELECT count(*) FROM ids, post_comments(ids.post)) = 0);
SELECT set_config('request.jwt.claim.sub', '40400000-0000-4000-8000-000000000001', true);
SELECT rep('P27 and their likes and comments leave the post',
  (SELECT like_count = 0 AND comment_count = 1 FROM discover_feed() WHERE body = 'new post'));
DO $$ BEGIN
  FOR i IN 1..101 LOOP INSERT INTO friend_post_comments (post_id, body) SELECT post, 'x' FROM ids; END LOOP;
  PERFORM rep('P28 a hundred comments a day', false);
EXCEPTION WHEN raise_exception THEN PERFORM rep('P28 a hundred comments a day', true); END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM post_comments('40400000-0000-4000-8000-000000000001');
  PERFORM rep('P29 signed out reads nothing', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('P29 signed out reads nothing', true); END $$;
ROLLBACK;
