// Real Microsoft Teams test data: the tenant's test teacher as LMS faculty, and one live class without a
// meeting link so the create-meetings job (or Admin → Timetable → Create Teams meetings) creates a real
// Teams meeting. Run after `pnpm db:seed` and `pnpm db:seed:testing`:  node seed/seed-teams-test.mjs
import { refuseOnRealContent } from './lib/guard.mjs';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });
const PASSWORD = 'Ssu@2026!';
const EMAIL = process.env.MS_TEST_TEACHER_UPN || 'odl.testteacher@srisriuniversity.edu.in';

const supabase = createClient(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
await refuseOnRealContent(db);
const one = async (sql, params) => (await db.query(sql, params)).rows[0] ?? null;

try {
  // 1. Faculty login for the tenant's test teacher.
  let prof = await one(`select id from public.profiles where email = $1`, [EMAIL]);
  if (!prof) {
    const { data, error } = await supabase.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'ODL Test Teacher' } });
    if (error) throw new Error(`createUser: ${error.message}`);
    await db.query(`insert into public.profiles (id, email, full_name) values ($1, $2, 'ODL Test Teacher') on conflict (id) do nothing`, [data.user.id, EMAIL]);
    prof = { id: data.user.id };
  } else {
    await supabase.auth.admin.updateUserById(prof.id, { password: PASSWORD, email_confirm: true });
  }
  await db.query(`update public.profiles set full_name = 'ODL Test Teacher', roles = '{faculty}', is_active = true, mfa_enrolled = true where id = $1`, [prof.id]);

  // 2. Teach Business Statistics (PGDBA101) in both PGDBA batches.
  const subj = await one(`select s.id from public.subjects s join public.programs p on p.id = s.program_id where p.code = 'PGDBA' and s.code = 'PGDBA101'`);
  if (!subj) throw new Error('PGDBA101 not found — run pnpm db:seed:testing first');
  const batches = (await db.query(`select b.id from public.batches b join public.programs p on p.id = b.program_id where p.code = 'PGDBA'`)).rows;
  for (const b of batches) {
    await db.query(`insert into public.subject_faculty (subject_id, batch_id, faculty_id) select $1, $2, $3 where not exists (select 1 from public.subject_faculty where subject_id = $1 and batch_id = $2 and faculty_id = $3)`, [subj.id, b.id, prof.id]);
  }

  // 3. A live class tomorrow 11:00–12:00 IST for the Jul-2026 (Semester 1) batch, with no meeting link yet.
  const bs = await one(`select bs.id from public.batch_semesters bs join public.batches b on b.id = bs.batch_id join public.programs p on p.id = b.program_id join public.semesters s on s.id = bs.semester_id
                        where p.code = 'PGDBA' and b.intake_label = 'Jul-2026' and s.number = 1`);
  const ch = await one(`select c.id, c.title from public.chapters c join public.modules m on m.id = c.module_id where m.subject_id = $1 order by m."order", c."order" limit 1`, [subj.id]);
  const day = new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const starts = new Date(`${day}T11:00:00+05:30`), ends = new Date(`${day}T12:00:00+05:30`);
  await db.query(`delete from public.sessions where title like 'Live class (Teams test)%' and join_url is null`);
  const s = await one(`insert into public.sessions (batch_semester_id, subject_id, chapter_id, faculty_id, title, starts_at, ends_at, provider, status)
                       values ($1, $2, $3, $4, $5, $6, $7, 'teams', 'scheduled') returning id`, [bs.id, subj.id, ch.id, prof.id, `Live class (Teams test): ${ch.title}`, starts, ends]);
  console.log(`Teams test teacher: ${EMAIL} / ${PASSWORD} (faculty, PGDBA101)`);
  console.log(`Session ${s.id}: ${day} 11:00–12:00 IST, no meeting yet. Run /api/cron/create-meetings or use Admin → Timetable → Create Teams meetings.`);
} finally {
  await db.end();
}
