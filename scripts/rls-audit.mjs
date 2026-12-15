// RLS audit: for each seeded role, run `select count(*)` on every public table under that user's JWT
// and report errors (e.g. policy recursion). Usage: node scripts/rls-audit.mjs
import 'dotenv/config'; import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } }); await c.connect();
const users = { student: 'student05', faculty: 'faculty.anjali', admin: 'admin.olcell', mentor: 'mentor.suresh', evaluator: 'evaluator.meera', proctor: 'proctor.ravi', applicant: 'student03' };
const tables = (await c.query("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and table_name <> '_migrations' order by 1")).rows.map(r => r.table_name);
let errors = 0;
const matrix = {};
for (const [role, local] of Object.entries(users)) {
  const uid = (await c.query("select id from profiles where email=$1", [`${local}@srisriuniversity.edu.in`])).rows[0]?.id;
  if (!uid) { console.log('missing user', role); continue; }
  for (const t of tables) {
    await c.query('begin');
    await c.query("select set_config('request.jwt.claims', $1, true), set_config('role','authenticated', true)", [JSON.stringify({ sub: uid, role: 'authenticated' })]);
    try { const r = await c.query(`select count(*)::int n from public.${t}`); (matrix[t] ??= {})[role] = r.rows[0].n; }
    catch (e) { errors++; (matrix[t] ??= {})[role] = 'ERR'; console.log(`ERROR [${role}] ${t}: ${e.message}`); }
    await c.query('rollback');
  }
}
const roles = Object.keys(users);
console.log('\n' + 'table'.padEnd(24) + roles.map(r => r.slice(0, 9).padStart(10)).join(''));
for (const t of tables) console.log(t.padEnd(24) + roles.map(r => String(matrix[t]?.[r] ?? '').padStart(10)).join(''));
console.log(`\n${errors} errors across ${tables.length} tables × ${roles.length} roles`);
await c.end(); process.exitCode = errors ? 1 : 0;
