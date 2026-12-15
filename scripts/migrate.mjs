// Runs SQL migrations in /supabase/migrations against DATABASE_URL (hosted or local).
// Usage: node scripts/migrate.mjs [--reset]
import 'dotenv/config';
import pg from 'pg';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'supabase', 'migrations');
const reset = process.argv.includes('--reset');
const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL missing'); process.exit(1); }

const client = new pg.Client({ connectionString: url, ssl: url.includes('localhost') || url.includes('127.0.0.1') ? false : { rejectUnauthorized: false } });
await client.connect();
try {
  if (reset) {
    console.log('Resetting public schema…');
    await client.query(`drop schema if exists public cascade; create schema public;
      grant usage on schema public to postgres, anon, authenticated, service_role;
      grant all on schema public to postgres, service_role;
      alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
      alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;`);
    await client.query(`drop schema if exists lms cascade;`);
    await client.query(`delete from storage.objects; delete from storage.buckets;`).catch(() => {});
    await client.query(`delete from auth.users;`).catch(() => {});
  }
  await client.query(`create table if not exists public._migrations (name text primary key, applied_at timestamptz default now())`);
  const applied = new Set((await client.query('select name from public._migrations')).rows.map(r => r.name));
  const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (applied.has(f)) { console.log('skip ', f); continue; }
    const sql = readFileSync(join(dir, f), 'utf8');
    process.stdout.write('apply ' + f + ' … ');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into public._migrations(name) values($1)', [f]);
      await client.query('commit');
      console.log('ok');
    } catch (e) {
      await client.query('rollback');
      console.log('FAILED');
      console.error(e.message);
      process.exit(1);
    }
  }
  console.log('Migrations complete.');
} finally { await client.end(); }
