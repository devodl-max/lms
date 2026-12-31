// Demo / test logins for the BBA and MCA demo (idempotent).
//
//   node scripts/demo-accounts.mjs            create or refresh every demo.* account and the demo exams
//   node scripts/demo-accounts.mjs --remove   delete them again
//
// Only accounts whose email starts with "demo." are touched. Students are enrolled the same way as the bulk import
// (auth user -> application FEE_PAID -> enrol_from_application -> first-instalment invoice), faculty are assigned
// to every subject of their programme, mentors to their programme's demo students. Each programme also gets an
// open "Demo exam" (one paper from the real question bank) so the exam flow can be shown at any time.
// The password comes from DEMO_PASSWORD in the root .env (never committed).
import 'dotenv/config';
import fs from 'node:fs';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';

const { DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY, DEMO_PASSWORD } = process.env;
if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_SECRET_KEY || !DEMO_PASSWORD) {
  console.error('DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY and DEMO_PASSWORD must be set in the root .env');
  process.exit(1);
}
const DOMAIN = 'srisriuniversity.edu.in';
const REMOVE = process.argv.includes('--remove');

/** role key -> roles, name. Programme accounts get BBA / MCA in their email. */
const SHARED = [
  { key: 'superadmin', roles: ['super_admin'], name: 'Demo Super Admin' },
  { key: 'admin', roles: ['admin'], name: 'Demo Admin (OL Cell)' },
  { key: 'helpdesk', roles: ['helpdesk'], name: 'Demo Helpdesk' },
  { key: 'proctor', roles: ['proctor'], name: 'Demo Proctor' },
];
const PROGRAMS = {
  BBA: { students: ['Ananya Das', 'Rohit Panda'], faculty: 'Dr. Priyanka Rath', mentor: 'Subhashree Nayak', evaluator: 'Prof. Manoj Mishra' },
  MCA: { students: ['Sneha Mohanty', 'Arjun Sahoo'], faculty: 'Dr. Sourav Behera', mentor: 'Lipika Patnaik', evaluator: 'Prof. Debashis Jena' },
};
const email = (k) => `demo.${k}@${DOMAIN}`;

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
const db = new pg.Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = async (sql, params = []) => (await db.query(sql, params)).rows;

async function authUser(mail, name) {
  const [p] = await q(`select id from auth.users where email = $1`, [mail]);
  if (p) {
    await supabase.auth.admin.updateUserById(p.id, { password: DEMO_PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
    return p.id;
  }
  const { data, error } = await supabase.auth.admin.createUser({ email: mail, password: DEMO_PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(`${mail}: ${error.message}`);
  return data.user.id;
}

async function profile(id, mail, name, roles, extra = {}) {
  await q(`insert into public.profiles (id, email, full_name, roles, mfa_enrolled, is_active, identity_provider)
           values ($1, $2, $3, $4::public.user_role[], true, true, 'email')
           on conflict (id) do update set email = excluded.email, full_name = excluded.full_name, roles = excluded.roles, mfa_enrolled = true, is_active = true`,
    [id, mail, name, roles]);
  if (Object.keys(extra).length) {
    const cols = Object.keys(extra);
    await q(`update public.profiles set ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1`, [id, ...cols.map((c) => extra[c])]);
  }
}

async function remove() {
  const users = await q(`select id, email from auth.users where email like 'demo.%@' || $1`, [DOMAIN]);
  const ids = users.map((u) => u.id);
  const exams = await q(`select e.id from exams e join exam_schedules s on s.id = e.exam_schedule_id where s.name like 'Demo exam%'`);
  const eids = exams.map((e) => e.id);
  await q(`delete from evaluations where exam_attempt_id in (select id from exam_attempts where exam_id = any($1::uuid[]))`, [eids]);
  await q(`delete from proctoring_sessions where exam_attempt_id in (select id from exam_attempts where exam_id = any($1::uuid[]))`, [eids]);
  await q(`delete from exam_attempts where exam_id = any($1::uuid[])`, [eids]);
  await q(`delete from exam_registrations where exam_id = any($1::uuid[])`, [eids]);
  await q(`delete from exams where id = any($1::uuid[])`, [eids]);
  await q(`delete from exam_schedules where name like 'Demo exam%'`);
  await q(`delete from papers where title like 'Demo exam%'`);
  for (const t of ['payments', 'invoices', 'enrolments', 'applications']) await q(`delete from public.${t} where ${t === 'applications' ? 'user_id' : 'student_id'} = any($1::uuid[])`, [ids]).catch((e) => console.warn(t, e.message));
  for (const u of users) await supabase.auth.admin.deleteUser(u.id).catch(() => undefined);
  console.log(`removed ${users.length} demo accounts and ${eids.length} demo exams`);
}

async function create() {
  const out = [];
  for (const a of SHARED) {
    const id = await authUser(email(a.key), a.name);
    await profile(id, email(a.key), a.name, a.roles);
    out.push({ role: a.roles[0], email: email(a.key), name: a.name });
  }
  const [adminRow] = await q(`select id from profiles where email = $1`, [email('admin')]);

  for (const [code, cfg] of Object.entries(PROGRAMS)) {
    const [prog] = await q(`select id, code, name, fee_structure from programs where code = $1`, [code]);
    // The current first-semester intake (Jul-2026), so the demo learner sees semester 1 now.
    const [batch] = await q(`select b.id, b.intake_label from batches b where b.program_id = $1 and b.status = 'running' order by b.start_date desc limit 1`, [prog.id]);

    // Staff for the programme.
    const fac = await authUser(email(`${code.toLowerCase()}.faculty`), cfg.faculty);
    await profile(fac, email(`${code.toLowerCase()}.faculty`), cfg.faculty, ['faculty']);
    await q(`insert into subject_faculty (subject_id, faculty_id) select s.id, $2 from subjects s where s.program_id = $1
             and not exists (select 1 from subject_faculty x where x.subject_id = s.id and x.faculty_id = $2)`, [prog.id, fac]);
    const men = await authUser(email(`${code.toLowerCase()}.mentor`), cfg.mentor);
    await profile(men, email(`${code.toLowerCase()}.mentor`), cfg.mentor, ['mentor']);
    const ev = await authUser(email(`${code.toLowerCase()}.evaluator`), cfg.evaluator);
    await profile(ev, email(`${code.toLowerCase()}.evaluator`), cfg.evaluator, ['evaluator']);
    out.push({ role: 'faculty', program: code, email: email(`${code.toLowerCase()}.faculty`), name: cfg.faculty });
    out.push({ role: 'mentor', program: code, email: email(`${code.toLowerCase()}.mentor`), name: cfg.mentor });
    out.push({ role: 'evaluator', program: code, email: email(`${code.toLowerCase()}.evaluator`), name: cfg.evaluator });

    // Students, enrolled like the bulk import.
    const studentIds = [];
    for (const [i, name] of cfg.students.entries()) {
      const mail = email(`${code.toLowerCase()}.student${i + 1}`);
      const id = await authUser(mail, name);
      await profile(id, mail, name, ['student'], { mobile: `+9190000${code === 'BBA' ? '1' : '2'}000${i + 1}`, dob: i ? '2004-08-21' : '2005-03-14', gender: i ? 'male' : 'female', aadhaar_verified: true, aadhaar_ref: `AADHAAR-OK-DEMO-${code}-${i + 1}` });
      let [enr] = await q(`select id, enrolment_id from enrolments where student_id = $1 and program_id = $2`, [id, prog.id]);
      if (!enr) {
        const [app] = await q(`insert into applications (program_id, batch_id, user_id, email, mobile, applicant, status, submitted_at, consent_accepted_at, privacy_version, email_verified_at, mobile_verified_at, remarks)
          values ($1, $2, $3, $4, $5, $6::jsonb, 'FEE_PAID', now(), now(), 'import', now(), now(), $7::jsonb) returning id`,
          [prog.id, batch.id, id, mail, `+9190000${code === 'BBA' ? '1' : '2'}000${i + 1}`, JSON.stringify({ full_name: name, source: 'demo' }), JSON.stringify([{ by: adminRow.id, at: new Date().toISOString(), text: 'Demo account', status: 'FEE_PAID' }])]);
        await q(`select public.enrol_from_application($1, $2)`, [app.id, adminRow.id]);
        [enr] = await q(`select id, enrolment_id from enrolments where student_id = $1 and program_id = $2`, [id, prog.id]);
        // First instalment: paid for student 1, due for student 2 (so the fee payment can be demonstrated).
        const first = prog.fee_structure?.instalments?.[0] ?? { no: 1, label: 'Semester 1 fee', amount: 30000 };
        const [{ no }] = await q(`select public.next_invoice_no() as no`);
        await q(`insert into invoices (student_id, application_id, enrolment_id, invoice_no, description, line_items, amount, due_at, status, paid_at)
          values ($1, $2, $3, $4, $5, $6::jsonb, $7, now() + interval '15 days', $8, $9)`,
          [id, app.id, enr.id, no, `${code} ${first.label} (instalment ${first.no})`, JSON.stringify([{ head: first.label, amount: first.amount, instalment_no: first.no }]), first.amount, i === 0 ? 'paid' : 'due', i === 0 ? new Date().toISOString() : null]);
      }
      // A paid invoice needs its payment and receipt, as the bulk import records it.
      await q(`insert into payments (invoice_id, student_id, gateway, amount, status, receipt_no, payment_id, raw)
        select i.id, i.student_id, 'offline', i.amount, 'captured', public.next_receipt_no(), 'DEMO-' || i.invoice_no, '{"mode":"demo"}'::jsonb
        from invoices i where i.student_id = $1 and i.status = 'paid' and not exists (select 1 from payments p where p.invoice_id = i.id)`, [id]);
      studentIds.push(id);
      out.push({ role: 'student', program: code, email: mail, name, enrolment: enr.enrolment_id, batch: batch.intake_label });
    }
    // Demo mentor looks after the demo students.
    await q(`update mentor_assignments set active = false where student_id = any($1::uuid[]) and mentor_id <> $2`, [studentIds, men]);
    for (const sid of studentIds) await q(`insert into mentor_assignments (mentor_id, student_id, batch_id, active) values ($1, $2, $3, true) on conflict (mentor_id, student_id) do update set active = true`, [men, sid, batch.id]);

    // Open demo exam (first semester-1 subject that has MCQs), proctored with the configured proctoring.
    const [bs] = await q(`select bs.id from batch_semesters bs join semesters sm on sm.id = bs.semester_id where bs.batch_id = $1 and sm.number = 1`, [batch.id]);
    const [subj] = await q(`select s.id, s.code, s.name from subjects s join semesters sm on sm.id = s.semester_id where s.program_id = $1 and sm.number = 1
                            and (select count(*) from question_bank b where b.subject_id = s.id and b.type = 'mcq' and b.deleted_at is null) >= 10 order by s.code limit 1`, [prog.id]);
    let [exam] = await q(`select e.id from exams e join exam_schedules s on s.id = e.exam_schedule_id where s.name = $1`, [`Demo exam ${code}`]);
    if (!exam) {
      const qs = await q(`select id from question_bank where subject_id = $1 and type = 'mcq' and deleted_at is null and exam_only = false order by md5(id::text) limit 10`, [subj.id]);
      const [paper] = await q(`insert into papers (subject_id, title, question_ids, total_marks, approved, locked) values ($1, $2, $3::uuid[], 10, true, true) returning id`, [subj.id, `Demo exam ${code} paper`, qs.map((r) => r.id)]);
      const [sch] = await q(`insert into exam_schedules (batch_semester_id, name, type) values ($1, $2, 'term_end') returning id`, [bs.id, `Demo exam ${code}`]);
      [exam] = await q(`insert into exams (enabled, exam_schedule_id, subject_id, starts_at, ends_at, duration_minutes, paper_id, paper_ids, proctoring_config, max_marks, pass_marks, grace_minutes)
        values (true, $1, $2, now() - interval '5 minutes', now() + interval '60 days', 20, $3, array[$3]::uuid[], '{"tab_switch_limit": 10}'::jsonb, 10, 4, 5) returning id`, [sch.id, subj.id, paper.id]);
    }
    for (const [i, sid] of studentIds.entries()) {
      await q(`insert into exam_registrations (exam_id, student_id, hall_ticket_no) values ($1, $2, $3) on conflict do nothing`, [exam.id, sid, `HT/DEMO/${code}/${i + 1}`]);
    }
    out.push({ role: 'exam', program: code, subject: `${subj.code} ${subj.name}`, exam: exam.id });
  }
  // Saved for the demo guide (docs/demo is gitignored); no passwords in it.
  fs.mkdirSync(new URL('../docs/demo/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../docs/demo/accounts.json', import.meta.url), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
}

try {
  if (REMOVE) await remove();
  else await create();
} finally {
  await db.end();
}
