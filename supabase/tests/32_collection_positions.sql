\set QUIET on
SET client_min_messages TO notice;

-- Custom collection order (20261214120000): each person's own, never anyone else's.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
 ('32320000-0000-4000-8000-000000000001', 'owner32@x.com'),
 ('32320000-0000-4000-8000-000000000002', 'friend32@x.com'),
 ('32320000-0000-4000-8000-000000000003', 'stranger32@x.com')
ON CONFLICT DO NOTHING;
INSERT INTO friendships (requester_id, addressee_id, status)
VALUES ('32320000-0000-4000-8000-000000000001', '32320000-0000-4000-8000-000000000002', 'accepted');
INSERT INTO collections (id, name, user_id) VALUES
 ('32320000-0000-4000-8000-0000000000c1', 'Shared one', '32320000-0000-4000-8000-000000000001'),
 ('32320000-0000-4000-8000-0000000000c2', 'Private one', '32320000-0000-4000-8000-000000000001');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '32320000-0000-4000-8000-000000000001', true);
SELECT share_collection_with_users('32320000-0000-4000-8000-0000000000c1', ARRAY['32320000-0000-4000-8000-000000000002']::uuid[]);

-- The owner orders both of theirs.
INSERT INTO collection_positions (collection_id, position) VALUES
 ('32320000-0000-4000-8000-0000000000c2', 0), ('32320000-0000-4000-8000-0000000000c1', 1);
SELECT rep('P1 owner saves their own order, user filled in for them',
  (SELECT count(*) FROM collection_positions WHERE user_id = '32320000-0000-4000-8000-000000000001') = 2);

-- The friend orders the shared one in their own list, without touching the owner's.
SELECT set_config('request.jwt.claim.sub', '32320000-0000-4000-8000-000000000002', true);
INSERT INTO collection_positions (collection_id, position) VALUES ('32320000-0000-4000-8000-0000000000c1', 0);
SELECT rep('P2 a member orders a shared collection for themselves',
  (SELECT position FROM collection_positions WHERE collection_id = '32320000-0000-4000-8000-0000000000c1') = 0);
SELECT rep('P3 a member sees only their own order, not the owner''s',
  (SELECT count(*) FROM collection_positions) = 1);
UPDATE collection_positions SET position = 9 WHERE user_id = '32320000-0000-4000-8000-000000000001';
SELECT rep('P4 a member cannot change the owner''s order', NOT EXISTS (
  SELECT 1 FROM collection_positions WHERE position = 9));

DO $$
BEGIN
  INSERT INTO collection_positions (collection_id, position) VALUES ('32320000-0000-4000-8000-0000000000c2', 0);
  PERFORM rep('P5 a member cannot add a collection they are not in', false);
EXCEPTION WHEN insufficient_privilege OR check_violation THEN
  PERFORM rep('P5 a member cannot add a collection they are not in', true);
END $$;

DO $$
BEGIN
  INSERT INTO collection_positions (user_id, collection_id, position)
  VALUES ('32320000-0000-4000-8000-000000000001', '32320000-0000-4000-8000-0000000000c1', 5);
  PERFORM rep('P6 nobody writes an order for someone else', false);
EXCEPTION WHEN insufficient_privilege OR check_violation THEN
  PERFORM rep('P6 nobody writes an order for someone else', true);
END $$;

-- A stranger sees and writes nothing.
SELECT set_config('request.jwt.claim.sub', '32320000-0000-4000-8000-000000000003', true);
SELECT rep('P7 a stranger sees no one''s order', (SELECT count(*) FROM collection_positions) = 0);
DO $$
BEGIN
  INSERT INTO collection_positions (collection_id, position) VALUES ('32320000-0000-4000-8000-0000000000c1', 0);
  PERFORM rep('P8 a stranger cannot order a collection they cannot see', false);
EXCEPTION WHEN insufficient_privilege OR check_violation THEN
  PERFORM rep('P8 a stranger cannot order a collection they cannot see', true);
END $$;

-- 01_write_policies grants every table to the API roles, so this checks what a signed-out visitor can
-- actually see and write, not the grant list (live has no anon grant at all; checked 14 Dec).
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$
DECLARE seen int; wrote boolean;
BEGIN
  BEGIN SELECT count(*) INTO seen FROM collection_positions; EXCEPTION WHEN insufficient_privilege THEN seen := 0; END;
  BEGIN
    INSERT INTO collection_positions (user_id, collection_id, position)
    VALUES ('32320000-0000-4000-8000-000000000003', '32320000-0000-4000-8000-0000000000c1', 3);
    wrote := true;
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN wrote := false; END;
  PERFORM rep('P9 signed-out visitors see and write nothing', seen = 0 AND NOT wrote);
END $$;

RESET ROLE;
-- Deleting a collection takes everyone's position for it.
DELETE FROM collections WHERE id = '32320000-0000-4000-8000-0000000000c1';
SELECT rep('P10 deleting a collection removes its positions', NOT EXISTS (
  SELECT 1 FROM collection_positions WHERE collection_id = '32320000-0000-4000-8000-0000000000c1'));
ROLLBACK;
