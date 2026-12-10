// Rehearses the full launch (December 2026) on a throwaway Postgres built in production's CURRENT state:
// the first 56 migrations (production's list, checked 9 Dec 2026), with made-up rows that mimic production's quirks.
// Not part of the app or CI. See scripts/release-rehearsal/README.md.
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { splitSql } from './split.mjs';

const SP = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const REPO = process.env.REPO || path.resolve(SP, '..', '..');
const DATA = path.join(os.tmpdir(), 'release-rehearsal-launch-data');
const PORT = 54338;
try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) { console.error('cannot clear data dir', e.message); process.exit(2); }
const server = new EmbeddedPostgres({ databaseDir: DATA, user: 'postgres', password: 'test', port: PORT, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
// psql "\i /tmp/mig/<file>" lines (a test re-running a migration, as CI does) are inlined from supabase/migrations;
// every other psql command is dropped.
const strip = (s) => s.replace(/\r\n/g, '\n').split('\n').map((l) => {
  const m = l.match(/^\\i\s+\/tmp\/mig\/(\S+)/);
  return m ? strip(fs.readFileSync(path.join(REPO, 'supabase/migrations', m[1]), 'utf8')) : l;
}).filter((l) => !/^\\/.test(l)).join('\n');
const conn = (db) => { const c = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'test', database: db }); c.on('error', () => {}); return c; };
const run = async (c, f, o = {}) => { const h = (m) => o.notices?.push(m.message); c.on('notice', h); try { for (const st of splitSql(strip(fs.readFileSync(f, 'utf8')))) { try { await c.query(st); } catch (e) { if (o.tolerant && e.code === '42710') continue; throw e; } } } finally { c.removeListener('notice', h); } };
let fails = 0;
const check = (label, ok, got) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '  got: ' + JSON.stringify(got).slice(0, 700))); if (!ok) fails++; };

const MIG = path.join(REPO, 'supabase/migrations');
const all = fs.readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort();
const base = all.filter((f) => f.slice(0, 14) <= '20261118140000');
const launch = all.filter((f) => f.slice(0, 14) > '20261118140000');
const FP = fs.readFileSync(path.join(SP, '..', 'schema-fingerprint.sql'), 'utf8');

async function snapshot(c, withData) {
  const rows = (await c.query(FP)).rows.map((r) => `${r.k}|${r.n}|${r.h}`);
  const acl = (await c.query(`select 'acl|'||p.oid::regprocedure::text||'|'||coalesce((select string_agg(a::text, ',' order by a::text) from unnest(p.proacl) a),'')||'|'||coalesce(array_to_string(p.proconfig,','),'') x from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname<>'rep' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')`)).rows.map((r) => r.x);
  const tabAcl = (await c.query(`select 'tableacl|'||c.relname||'|'||coalesce((select string_agg(a::text, ',' order by a::text) from unnest(c.relacl) a),'') x from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v')`)).rows.map((r) => r.x);
  const sett = (await c.query(`select 'setting|'||key||'|'||value::text x from public.app_settings`)).rows.map((r) => r.x);
  let data = [];
  if (withData) {
    for (const [t, drop] of [['saved_venues', ['legacy_duplicate']], ['plans', ['end_time', 'end_date']], ['stops', []], ['profiles', []], ['plan_invites', []], ['collections', []], ['collection_venues', []], ['rsvps', []]]) {
      const ex = drop.map((d) => `- '${d}'`).join(' ');
      const r = (await c.query(`select count(*)::int n, coalesce(md5(string_agg((to_jsonb(t) ${ex})::text, '' order by (to_jsonb(t) ${ex})::text)), '') h from public.${t} t`)).rows[0];
      data.push(`data|${t}|${r.n}|${r.h}`);
    }
  }
  return [...rows, ...acl, ...tabAcl, ...sett, ...data].sort();
}
const diff = (a, b) => { const A = new Set(a), B = new Set(b); return { onlyBefore: a.filter((x) => !B.has(x)).map((x) => x.slice(0, 170)), onlyAfter: b.filter((x) => !A.has(x)).map((x) => x.slice(0, 170)) }; };
const same = (label, a, b) => { const d = diff(a, b); check(label, d.onlyBefore.length === 0 && d.onlyAfter.length === 0, d); };

// Production-like quirks (from the read-only counts): duplicate saved venues, many plans with no owner, shared collections with private notes.
async function seed(c) {
  const U = (n) => `a${n}000000-0000-4000-8000-00000000000${n}`;
  for (const n of [1, 2, 3]) await c.query(`insert into auth.users (id,email) values ($1,$2) on conflict do nothing`, [U(n), `u${n}@x.invalid`]);
  for (const n of [1, 2, 3]) await c.query(`insert into profiles (id, display_name) values ($1,$2) on conflict (id) do nothing`, [U(n), `U${n}`]);
  // The legacy-flag lock trigger would clear the flag on insert; the seed writes rows as production holds them.
  await c.query(`set session_replication_role = replica`);
  // Production after 19 Nov: older duplicates are kept but flagged legacy_duplicate (5 of them), as the duplicate rule left them.
  await c.query(`insert into saved_venues (user_id,name,address,type,personal_note,created_at,legacy_duplicate) values
    ($1,'Dup Cafe','1 Dup St','food','first note', now() - interval '3 days', true),($1,' dup CAFE','1 DUP st','food','second note', now() - interval '2 days', true),($1,'Dup Cafe','1 Dup St','food',null, now() - interval '1 day', false),
    ($1,'Solo Bar','2 Solo St','bar','private solo note', now(), false),
    ($2,'Dup Cafe','1 Dup St','food',null, now(), false),($2,'Pair','3 Pair St','food','n1', now() - interval '2 days', true),($2,'Pair','3 Pair St','food','n2', now() - interval '1 day', false),
    ($1,'Triple','4 T St','food',null, now() - interval '5 days', true),($1,'triple','4 t st','food',null, now() - interval '4 days', true),($1,'TRIPLE','4 T St','food',null, now() - interval '3 days', false)`, [U(1), U(2)]);
  await c.query(`set session_replication_role = origin`);
  for (let i = 0; i < 20; i++) await c.query(`insert into plans (title,date,host_name,user_id) values ($1, current_date, 'Host', $2)`, [`Device plan ${i}`, `device-${i}`]);
  await c.query(`insert into plans (title,date,host_name,user_id,owner_id) values ('Owned plan', current_date, 'Host', $1::text, $1::uuid)`, [U(1)]);
  const plan = (await c.query(`select id from plans where title='Owned plan'`)).rows[0].id;
  const cols = (await c.query(`select column_name, data_type, column_default is not null as hasdef from information_schema.columns where table_schema='public' and table_name='stops' and is_nullable='NO' order by ordinal_position`)).rows;
  for (let i = 0; i < 5; i++) {
    const names = [], vals = [];
    for (const col of cols) {
      if (col.hasdef && col.column_name !== 'plan_id') continue;
      names.push(col.column_name);
      vals.push(col.column_name === 'plan_id' ? `'${plan}'` : col.data_type === 'uuid' ? `'${U(1)}'` : /int|numeric/.test(col.data_type) ? String(i) : col.data_type === 'date' ? 'current_date' : /time/.test(col.data_type) ? `'19:00'` : col.data_type === 'boolean' ? 'false' : `'stop ${i}'`);
    }
    await c.query(`insert into stops (${names.join(',')}) values (${vals.join(',')})`);
  }
  await c.query(`insert into collections (name, user_id) values ('Shared col', $1)`, [U(1)]).catch(() => {});
  const col = (await c.query(`select id from collections where name='Shared col'`)).rows[0];
  const solo = (await c.query(`select id from saved_venues where name='Solo Bar'`)).rows[0];
  if (col && solo) {
    await c.query(`insert into collection_venues (collection_id, venue_id, added_by) values ($1,$2,$3)`, [col.id, solo.id, U(1)]).catch(() => {});
    await c.query(`insert into collection_members (collection_id, user_id, added_by) values ($1,$2,$3)`, [col.id, U(2), U(1)]).catch(() => {});
  }
}
const applyList = async (c, list) => { for (const m of list) await run(c, path.join(MIG, m)); };
const rollbackFile = (m) => path.join(REPO, 'supabase/rollback', m.replace(/\.sql$/, '.rollback.sql'));

async function makeDb(name, files, withSeed) {
  const root = conn('postgres'); await root.connect(); await root.query(`create database ${name}`); await root.end();
  const c = conn(name); await c.connect();
  await run(c, path.join(REPO, 'supabase/tests/00_platform_stub.sql'), { tolerant: true });
  // Supabase Storage exists on every real project; the plain Postgres here needs a minimal stand-in for the photo buckets.
  await c.query(`create schema if not exists storage;
    create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    alter table storage.objects enable row level security;`);
  await applyList(c, files);
  if (withSeed) await seed(c);
  return c;
}


// Hashes each seeded table using only the columns it had before the launch, so new columns don't count as a change.
async function dataOn(c, cols) {
  const out = {};
  for (const [t, list] of Object.entries(cols)) {
    const sel = list.map((x) => `'${x}', t."${x}"`).join(', ');
    const r = (await c.query(`select count(*)::int n, coalesce(md5(string_agg(jsonb_build_object(${sel})::text, '' order by jsonb_build_object(${sel})::text)), '') h from public.${t} t`)).rows[0];
    out[t] = `${r.n}|${r.h}`;
  }
  return out;
}

try {
  await server.initialise(); await server.start();
  console.log(`production state = ${base.length} migrations; launch = ${launch.length}: ${launch.map((m) => m.slice(0, 14)).join(', ')}`);
  check('production state is the 56 migrations production lists', base.length === 56, base.length);
  check('the launch is 28 migrations', launch.length === 28, launch.length);

  const ref = await makeDb('ref', all, false);
  const refSnap = await snapshot(ref, false);
  const prod = await makeDb('prod', base, true);
  const tables = ['saved_venues', 'plans', 'stops', 'profiles', 'plan_invites', 'collections', 'collection_venues', 'rsvps'];
  const cols = {};
  for (const t of tables) cols[t] = (await prod.query(`select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by 1`, [t])).rows.map((r) => r.column_name);
  const D0 = await dataOn(prod, cols);

  for (const m of launch) {
    try { await run(prod, path.join(MIG, m)); console.log('  applied ' + m); }
    catch (e) { check('apply ' + m, false, e.message); throw e; }
  }
  const S1 = await snapshot(prod, false);
  same('LAUNCH: production + the 28 migrations is identical to a clean build of all 84 (structure, access, settings)', refSnap, S1);
  const D1 = await dataOn(prod, cols);
  check('LAUNCH: every existing row is kept and unchanged (saved venues, plans, stops, profiles, invites, collections, rsvps)', JSON.stringify(D0) === JSON.stringify(D1), { before: D0, after: D1 });
  const linked = (await prod.query(`select count(*)::int n from saved_venues`)).rows[0].n;
  check('LAUNCH: saved venues are all still there', linked === 10, linked);

  const tests = fs.readdirSync(path.join(REPO, 'supabase/tests')).filter((f) => /^(0[1-9]|[1-9][0-9])_.*\.sql$/.test(f)).sort();
  let pass = 0, fail = 0;
  for (const t of tests) {
    const tc = conn('prod'); await tc.connect(); const n = [];
    try { await run(tc, path.join(REPO, 'supabase/tests', t), { notices: n }); } catch (e) { fail++; console.log(`  TEST ${t}: ERROR ${e.message}`); await tc.end(); continue; }
    await tc.end();
    const lines = n.filter((x) => /PASS|FAIL/.test(x)), bad = lines.filter((x) => /FAIL/.test(x));
    pass += lines.length - bad.length; fail += bad.length;
    if (bad.length) bad.forEach((b) => console.log(`  TEST ${t}: ${b}`));
  }
  check(`TESTS: the project's ${tests.length} database test files pass on the launched state (${pass} checks pass, ${fail} fail)`, fail === 0 && pass > 250, { pass, fail });
  await prod.end(); await ref.end();
} catch (e) { console.log('ERROR', e.message); fails++; }
await server.stop();
console.log(fails ? `FAILURES: ${fails}` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
