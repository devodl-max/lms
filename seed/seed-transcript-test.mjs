// Test video for the no-download player, subtitles and transcript: uploads a short narrated MP4 to the private
// `content` bucket and adds it as a published video in PGDBA101 chapter 1.   node seed/seed-transcript-test.mjs <file.mp4>
import { refuseOnRealContent } from './lib/guard.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });
const file = process.argv[2];
if (!file) throw new Error('usage: node seed/seed-transcript-test.mjs <file.mp4>');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
await refuseOnRealContent(db);
try {
  const ch = (await db.query(`select c.id, s.id subject_id from public.chapters c join public.modules m on m.id = c.module_id join public.subjects s on s.id = m.subject_id where s.code = 'PGDBA101' order by m."order", c."order" limit 1`)).rows[0];
  const key = `${ch.subject_id}/${ch.id}/test-lecture-central-tendency.mp4`;
  const { error } = await supabase.storage.from('content').upload(key, fs.readFileSync(file), { contentType: 'video/mp4', upsert: true });
  if (error) throw new Error(error.message);
  await db.query(`delete from public.content_items where file_ref = $1`, [key]);
  const ord = (await db.query(`select coalesce(max("order"), 0) + 1 n from public.content_items where chapter_id = $1`, [ch.id])).rows[0].n;
  const it = (await db.query(`insert into public.content_items (chapter_id, type, title, "order", file_ref, version, is_downloadable, published_at, duration_seconds)
                              values ($1, 'video', 'U1-Central tendency (narrated test)-09', $2, $3, 1, false, now(), 34) returning id`, [ch.id, ord, key])).rows[0];
  console.log(`video ${it.id} (${key})`);
} finally { await db.end(); }
