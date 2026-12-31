// Imports the university's BBA and MCA student list so every student can sign in (idempotent, resumable).
//
//   node scripts/import-students.mjs docs/studentdatalms.xlsx            dry run: shows the plan, changes nothing
//   node scripts/import-students.mjs docs/studentdatalms.xlsx --apply    creates accounts, batches and enrolments
//   node scripts/import-students.mjs docs/studentdatalms.xlsx --remove   deletes the accounts this script created
//
// Input columns: Roll No, Student Name, Current Semester, Stream Name, Central Stream.
// The list has no email or mobile, so each student signs in with their ROLL NUMBER (the login form resolves it)
// and gets a random initial password. Behind the scenes the account email is <roll>@lms.srisriuniversity.edu.in
// (an LMS-only address; replace with real emails when the university provides them).
// Enrolment mirrors the bulk import (application FEE_PAID -> enrol_from_application), then the enrolment id is set
// to the roll number and current_semester to the list's semester. Batches are chosen by intake: in the Jul-Dec 2026
// session an odd semester s means the Jul-(2026-(s-1)/2) intake, an even one the Jan-(2026-(s-2)/2) intake; missing
// batches are created with 6-month semesters. No invoices are created (fee status is not in the list) and the random
// mentor that enrol_from_application picks is removed again (mentors to be assigned from the university's list).
// Credentials go to docs/students/student-logins.xlsx (gitignored).
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
const XLSX = createRequire(new URL('../apps/web/package.json', import.meta.url))('xlsx'); // xlsx is a dependency of the web app

const { DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_SECRET_KEY) { console.error('DATABASE_URL, SUPABASE_URL and SUPABASE_SECRET_KEY must be set in the root .env'); process.exit(1); }
const file = process.argv[2];
if (!file || !fs.existsSync(file)) { console.error('usage: node scripts/import-students.mjs <students.xlsx> [--apply|--remove]'); process.exit(1); }
const APPLY = process.argv.includes('--apply');
const REMOVE = process.argv.includes('--remove');
const DOMAIN = 'lms.srisriuniversity.edu.in';
const OUT_DIR = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'docs', 'students');
const OUT = path.join(OUT_DIR, 'student-logins.xlsx');
const SESSION_YEAR = 2026; // the current (Jul-Dec 2026) session

const rows = XLSX.utils.sheet_to_json(XLSX.readFile(file).Sheets[XLSX.readFile(file).SheetNames[0]], { defval: '' })
  .map((r) => ({ roll: String(r['Roll No']).trim(), name: String(r['Student Name']).trim().replace(/\s+/g, ' '), sem: Number(r['Current Semester']), stream: String(r['Stream Name']).trim(), central: String(r['Central Stream']).trim() }))
  .filter((r) => r.roll && r.name);
const programOf = (r) => (/^BBA/i.test(r.stream) || /BUSINESS ADMINISTRATION/i.test(r.central) ? 'BBA' : /MCA|COMPUTER APPLICATIONS/i.test(r.stream + r.central) ? 'MCA' : null);
const intakeOf = (sem) => (sem % 2 ? { label: `Jul-${SESSION_YEAR - (sem - 1) / 2}`, start: `${SESSION_YEAR - (sem - 1) / 2}-07-15` } : { label: `Jan-${SESSION_YEAR - (sem - 2) / 2}`, start: `${SESSION_YEAR - (sem - 2) / 2}-01-15` });
const emailOf = (roll) => `${roll.toLowerCase().replace(/[^a-z0-9-]/g, '-')}@${DOMAIN}`;
const password = () => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ', d = '23456789', l = 'abcdefghjkmnpqrstuvwxyz'; const pick = (s, n) => Array.from(crypto.randomBytes(n), (b) => s[b % s.length]).join(''); return `Ssu@${pick(a, 2)}${pick(l, 3)}${pick(d, 4)}`; };

const bad = rows.filter((r) => !programOf(r) || !(r.sem >= 1 && r.sem <= 8));
if (bad.length) { console.error('Rows with unknown programme or semester:', bad.map((r) => r.roll).join(', ')); process.exit(1); }

const db = new pg.Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

const programs = Object.fromEntries((await q(`select id, code, duration_semesters from programs where code in ('BBA','MCA')`)).map((p) => [p.code, p]));
const plan = {};
for (const r of rows) { const k = `${programOf(r)} ${intakeOf(r.sem).label} (semester ${r.sem})`; plan[k] = (plan[k] ?? 0) + 1; }
console.log(`${rows.length} students`); for (const [k, v] of Object.entries(plan).sort()) console.log(`  ${k}: ${v}`);

if (REMOVE) {
  const ids = (await q(`select id from profiles where email like $1`, [`%@${DOMAIN}`])).map((r) => r.id);
  console.log(`removing ${ids.length} imported students`);
  if (ids.length) {
    await q(`delete from mentor_assignments where student_id = any($1::uuid[])`, [ids]);
    await q(`delete from group_members where user_id = any($1::uuid[])`, [ids]);
    await q(`delete from enrolments where student_id = any($1::uuid[])`, [ids]);
    await q(`delete from applications where user_id = any($1::uuid[])`, [ids]);
    for (const id of ids) await supabase.auth.admin.deleteUser(id);
  }
  await db.end(); process.exit(0);
}
if (!APPLY) { console.log('dry run: add --apply to import'); await db.end(); process.exit(0); }

const [actor] = await q(`select id from profiles where 'super_admin' = any(roles) and email not like 'demo.%' order by created_at limit 1`);

// Batches (created when missing, with 6-month semesters like the admin screen does).
const batchCache = {};
async function batchFor(code, sem) {
  const { label, start } = intakeOf(sem); const key = `${code}|${label}`;
  if (batchCache[key]) return batchCache[key];
  const prog = programs[code];
  let [b] = await q(`select id from batches where program_id = $1 and intake_label = $2`, [prog.id, label]);
  if (!b) {
    const end = new Date(start); end.setMonth(end.getMonth() + prog.duration_semesters * 6); end.setDate(end.getDate() - 5);
    [b] = await q(`insert into batches (program_id, intake_label, start_date, end_date, status) values ($1, $2, $3, $4, 'running') returning id`, [prog.id, label, start, end.toISOString().slice(0, 10)]);
    await q(`insert into groups (name, type, batch_id) values ($1, 'batch', $2)`, [`${code} ${label}`, b.id]);
    console.log(`  created batch ${code} ${label}`);
  }
  // Semester blocks up to the programme length.
  for (const s of await q(`select id, number from semesters where program_id = $1 and not exists (select 1 from batch_semesters bs where bs.batch_id = $2 and bs.semester_id = semesters.id) order by number`, [prog.id, b.id])) {
    const st = new Date(start); st.setMonth(st.getMonth() + (s.number - 1) * 6);
    const en = new Date(st); en.setMonth(en.getMonth() + 6); en.setDate(en.getDate() - 5);
    await q(`insert into batch_semesters (batch_id, semester_id, start_date, end_date) values ($1, $2, $3, $4)`, [b.id, s.id, st.toISOString().slice(0, 10), en.toISOString().slice(0, 10)]);
  }
  return (batchCache[key] = b.id);
}

// Earlier passwords are kept so a re-run does not change anyone's login.
const prev = fs.existsSync(OUT) ? Object.fromEntries(XLSX.utils.sheet_to_json(XLSX.readFile(OUT).Sheets.Logins).map((r) => [r['Roll No'], r['Initial password']])) : {};
const out = [];
let done = 0, created = 0, failed = 0;
for (const r of rows) {
  const code = programOf(r); const mail = emailOf(r.roll);
  try {
    const batchId = await batchFor(code, r.sem);
    let [u] = await q(`select id from auth.users where email = $1`, [mail]);
    let pw = prev[r.roll];
    if (!u) {
      pw = password();
      const { data, error } = await supabase.auth.admin.createUser({ email: mail, password: pw, email_confirm: true, user_metadata: { full_name: r.name } });
      if (error) throw new Error(error.message);
      u = { id: data.user.id }; created++;
    }
    await q(`insert into profiles (id, email, full_name, roles, is_active, identity_provider) values ($1, $2, $3, '{student}', true, 'email')
             on conflict (id) do update set full_name = excluded.full_name, is_active = true`, [u.id, mail, r.name]);
    let [enr] = await q(`select id from enrolments where student_id = $1 and program_id = $2`, [u.id, programs[code].id]);
    if (!enr) {
      const [app] = await q(`insert into applications (program_id, batch_id, user_id, email, applicant, status, submitted_at, consent_accepted_at, privacy_version, email_verified_at, remarks)
        values ($1, $2, $3, $4, $5::jsonb, 'FEE_PAID', now(), now(), 'import', now(), $6::jsonb) returning id`,
        [programs[code].id, batchId, u.id, mail, JSON.stringify({ full_name: r.name, roll_no: r.roll, stream: r.stream, central_stream: r.central, source: 'university_list' }),
         JSON.stringify([{ by: actor?.id ?? null, at: new Date().toISOString(), text: 'Imported from the university student list', status: 'FEE_PAID' }])]);
      const [{ enr: id }] = await q(`select public.enrol_from_application($1, $2) as enr`, [app.id, actor?.id ?? null]);
      enr = { id };
      await q(`delete from mentor_assignments where student_id = $1`, [u.id]);
    }
    await q(`update enrolments set enrolment_id = $2, current_semester = $3 where id = $1`, [enr.id, r.roll, r.sem]);
    out.push({ 'Roll No': r.roll, 'Student Name': r.name, Programme: code, Stream: r.stream, Semester: r.sem, Batch: intakeOf(r.sem).label, 'Login ID': r.roll, 'Initial password': pw ?? '(set earlier; unchanged)', 'Account email (internal)': mail });
  } catch (e) {
    failed++; console.error(`  ${r.roll}: ${e.message}`);
    out.push({ 'Roll No': r.roll, 'Student Name': r.name, Programme: code, Stream: r.stream, Semester: r.sem, Batch: intakeOf(r.sem).label, 'Login ID': r.roll, 'Initial password': `FAILED: ${e.message}`, 'Account email (internal)': mail });
  }
  if (++done % 25 === 0) console.log(`  ${done}/${rows.length}`);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const wb = XLSX.utils.book_new();
const ws = XLSX.utils.json_to_sheet(out);
ws['!cols'] = [18, 30, 9, 40, 9, 10, 18, 18, 40].map((w) => ({ wch: w }));
XLSX.utils.book_append_sheet(wb, ws, 'Logins');
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
  ['How students sign in'], [''], ['1. Open https://lms-txx1.vercel.app/login and stay on the Student tab.'], ['2. Roll number or email: type the roll number exactly as on the ID card (capitals do not matter).'],
  ['3. Password: the initial password from the Logins sheet.'], ['4. Complete the quick check and press Sign in. Change the password from Profile > Security.'], [''],
  ['Keep this file private: it contains initial passwords. Do not email it as a whole; share each student\'s own row only.'],
]), 'Read me');
XLSX.writeFile(wb, OUT);
console.log(`done: ${created} new accounts, ${failed} failed, ${rows.length} rows -> ${path.relative(process.cwd(), OUT)}`);
await db.end();
