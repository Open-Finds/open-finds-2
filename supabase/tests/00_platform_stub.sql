-- Minimal stand-in for the Supabase platform objects the migrations rely on,
-- so the chain can be applied against plain Postgres for validation.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;

CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text,
  created_at timestamptz DEFAULT now()
);

CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION auth.role() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT COALESCE(current_setting('request.jwt.claim.role', true), 'anon') $$;

-- Assertion reporter shared by the test files.
CREATE OR REPLACE FUNCTION rep(l text, ok boolean) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  RAISE NOTICE '%', rpad(l,36) || CASE WHEN ok THEN ': PASS' ELSE ': ** FAIL **' END; END $$;

-- Real Supabase grants these to the API roles; the stub must too, or any policy
-- calling auth.uid() fails with "permission denied for schema auth".
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;
GRANT SELECT ON auth.users TO anon, authenticated, service_role;

-- Real Supabase also gives the API roles EXECUTE on every function created in
-- public (default privileges), so a migration's `REVOKE ... FROM PUBLIC` does
-- not close a function to signed-out callers. Without this line the stub hid
-- exactly that gap (sales_summary_for / partner_billing, Stage 1 task S1-04).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
-- And every new table, the same as Supabase: an update that takes access away has the last word.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;

-- Supabase Storage exists on every real project; event and stop photo
-- migrations (20261207130000) add a bucket and policies on storage.objects.
CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, owner uuid);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
