// Discussion Forum / Groups test data: a batch group for PGDBA Jul-2026 with all its learners and the two
// PGDBA101 faculty as members.   node seed/seed-community-test.mjs
import { refuseOnRealContent } from './lib/guard.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config({ path: path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), '.env') });
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
await refuseOnRealContent(db);
try {
  const b = (await db.query(`select b.id from public.batches b join public.programs p on p.id = b.program_id where p.code = 'PGDBA' and b.intake_label = 'Jul-2026'`)).rows[0];
  let g = (await db.query(`select id from public.groups where batch_id = $1 and type = 'batch'`, [b.id])).rows[0];
  if (!g) g = (await db.query(`insert into public.groups (name, type, batch_id) values ('PGDBA Jul-2026 – Batch group', 'batch', $1) returning id`, [b.id])).rows[0];
  const learners = (await db.query(`select student_id id from public.enrolments where batch_id = $1`, [b.id])).rows;
  const faculty = (await db.query(`select id from public.profiles where email in ('odl.testteacher@srisriuniversity.edu.in', 'faculty.anjali@srisriuniversity.edu.in')`)).rows;
  for (const u of learners) await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'member') on conflict do nothing`, [g.id, u.id]);
  for (const u of faculty) await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'moderator') on conflict do nothing`, [g.id, u.id]);
  console.log(`group ${g.id}: ${learners.length} learners + ${faculty.length} faculty`);
} finally { await db.end(); }
