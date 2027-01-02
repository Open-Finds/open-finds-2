/*
  # Custom order for collections (founder, 14 Dec 2026)

  Each person can drag their collections into their own order in the All
  collections window. The order is theirs alone: a collection a friend shared
  with them can sit anywhere in their list without changing the friend's.

  ## New table
  - `collection_positions`
    - `user_id` (uuid, references auth.users, cascade) — whose order this is
    - `collection_id` (uuid, references collections, cascade) — the collection
    - `position` (integer, 0 first) — where it sits in that person's list
    - Primary key (user_id, collection_id), so saving an order is an upsert

  ## Security
  - RLS on, user-scoped: a person reads and writes only their own rows.
  - Writing a row also needs access to the collection (owner or member), via
    the existing can_access_collection() check.
  - No service role, no new functions.

  ## Rollback
  DROP TABLE IF EXISTS collection_positions;
*/

CREATE TABLE IF NOT EXISTS collection_positions (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  collection_id uuid NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, collection_id)
);

-- The primary key covers lookups by user; this one covers the cascade from collections.
CREATE INDEX IF NOT EXISTS idx_collection_positions_collection ON collection_positions (collection_id);

ALTER TABLE collection_positions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_collection_positions" ON collection_positions;
CREATE POLICY "select_own_collection_positions" ON collection_positions FOR SELECT
  TO authenticated USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "insert_own_collection_positions" ON collection_positions;
CREATE POLICY "insert_own_collection_positions" ON collection_positions FOR INSERT
  TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id AND can_access_collection(collection_id));

DROP POLICY IF EXISTS "update_own_collection_positions" ON collection_positions;
CREATE POLICY "update_own_collection_positions" ON collection_positions FOR UPDATE
  TO authenticated USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND can_access_collection(collection_id));

DROP POLICY IF EXISTS "delete_own_collection_positions" ON collection_positions;
CREATE POLICY "delete_own_collection_positions" ON collection_positions FOR DELETE
  TO authenticated USING ((SELECT auth.uid()) = user_id);

REVOKE ALL ON collection_positions FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON collection_positions TO authenticated;
