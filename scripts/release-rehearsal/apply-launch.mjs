// Applies the December 2026 launch migrations to the LIVE database, exactly as they are in
// supabase/migrations, one at a time, each in its own transaction with its history row.
// Run only through scripts/apply-launch.ps1 (it asks for the password; this file never sees it
// except through the PGPASSWORD environment variable that pg reads itself).
// Stops at the first error (that migration is rolled back) or if any table loses rows.
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';

const LIVE = 'wfrlkifdlgmlbffumglt';
const uri = process.env.LAUNCH_DB_URI || '';
if (!uri.includes(LIVE)) { console.log('STOP: this is not the live project.'); process.exit(2); }

const SP = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const MIG = path.resolve(SP, '..', '..', 'supabase', 'migrations');
const files = fs.readdirSync(MIG).filter((f) => f.endsWith('.sql') && f.slice(0, 14) > '20261118140000').sort();

const c = new pg.Client({ connectionString: uri, ssl: process.env.LAUNCH_TEST_NO_SSL ? false : { rejectUnauthorized: false } });
c.on('error', () => {});
const COUNTS = `select (select count(*) from public.saved_venues)::int sv, (select count(*) from public.plans)::int plans,
  (select count(*) from public.stops)::int stops, (select count(*) from public.rsvps)::int rsvps,
  (select count(*) from public.profiles)::int profiles, (select count(*) from public.plan_invites)::int invites,
  (select count(*) from public.collections)::int cols, (select count(*) from public.friendships)::int friends,
  (select count(*) from auth.users)::int users`;
const show = (r) => Object.entries(r).map(([k, v]) => `${k} ${v}`).join(', ');

let code = 0;
try {
  await c.connect();
  const history = (await c.query('select count(*)::int n from supabase_migrations.schema_migrations')).rows[0].n;
  const already = (await c.query('select name from supabase_migrations.schema_migrations')).rows.map((r) => r.name);
  console.log(`Connected. Live has ${history} updates recorded; ${files.length} to apply.`);
  const before = (await c.query(COUNTS)).rows[0];
  console.log('Before: ' + show(before));
  if (files.length !== 28) throw new Error(`expected 28 files, found ${files.length}`);

  for (const [i, f] of files.entries()) {
    const name = f.slice(15, -4);
    if (already.includes(name)) { console.log(`${i + 1}/28 ${name}: already applied, skipped`); continue; }
    const sql = fs.readFileSync(path.join(MIG, f), 'utf8');
    await c.query('begin');
    try {
      await c.query(sql);
      await c.query(`insert into supabase_migrations.schema_migrations (version, name, statements, created_by)
        values ($1, $2, array[$3], 'launch-2026-12')`, [f.slice(0, 14), name, sql]);
      const now = (await c.query(COUNTS)).rows[0];
      const lost = Object.keys(before).filter((k) => now[k] < before[k]);
      if (lost.length) throw new Error('rows would be lost in: ' + lost.join(', '));
      await c.query('commit');
      console.log(`${i + 1}/28 ${name}: OK`);
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw new Error(`${name} was NOT applied (rolled back): ${e.message}`);
    }
  }
  const after = (await c.query(COUNTS)).rows[0];
  const total = (await c.query('select count(*)::int n from supabase_migrations.schema_migrations')).rows[0].n;
  console.log('After:  ' + show(after));
  console.log(`DONE. Live now has ${total} updates recorded.`);
} catch (e) {
  console.log('STOPPED: ' + e.message);
  code = 1;
} finally {
  await c.end().catch(() => {});
}
process.exit(code);
