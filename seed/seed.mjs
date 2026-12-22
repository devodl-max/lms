#!/usr/bin/env node
// SSU ODL LMS — demo seed. Run from repo root: `node seed/seed.mjs` (or `pnpm db:seed`).
// Idempotent: auth users are reused by email; all demo academic data hangs off the three demo programs
// and the demo users and is deleted and recreated on every run. See seed/README.md.
import { refuseOnRealContent } from './lib/guard.mjs';
import 'dotenv/config';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { makeClient, insertMany, one, rows, j, lit } from './lib/db.mjs';
import { rnd, int, chance, pick, shuffle, sample, sha256, hex, daysAgo, daysFromNow, ist, addDays, ymd, todayIST, between, MIN, HOUR, DAY, IPS, UAS, reseed } from './lib/rand.mjs';
import { STAFF, STUDENTS, PASSWORD, FACULTY_KEYS, MENTOR_KEYS } from './data/people.mjs';
import { PROGRAMS, BATCHES, semesterWindow, MBA_SUBJECTS, MCA_SUBJECTS, BBA_SUBJECTS, VIDEO_PRIMARY, VIDEO_BACKUPS, SAMPLE_PDF, readingText } from './data/curriculum.mjs';
import { generateQuestions, answerFor } from './data/questions.mjs';
import { HELP_ARTICLES } from './data/help.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
const { DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error('DATABASE_URL, SUPABASE_URL and SUPABASE_SECRET_KEY must be set in the root .env');
  process.exit(1);
}

const db = makeClient(DATABASE_URL);
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

const t0 = Date.now();
let step = 'connect';
const log = (msg) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${msg}`);
const stats = {};
const count = (k, n) => { stats[k] = (stats[k] || 0) + n; };

// ---------- shared state ----------
const U = {};            // key -> profile id (staff keys + student keys)
const PROG = {};         // code -> { id, ...cfg }
const SEM = {};          // `${code}:${n}` -> semester id
const BATCH = {};        // `${code}:${label}` -> batch row
const BSEM = {};         // `${code}:${label}:${n}` -> batch_semester id
const SUBJ = {};         // code -> { id, program, faculty_id, chapters:[{id,title,moduleTitle,moduleNo,order,items:{video,pdf,reading}}] }
const QB = {};           // subject code -> question rows (with id)
const QUIZ = {};         // chapter id -> quiz id (non-embedded)
const ASSIGN = {};       // subject code -> { past, future } assignment ids
const ENR = {};          // student key -> enrolment row
const inv = { year: {}, rcpt: {} };
const nextNo = (map, year, prefix) => { map[year] = (map[year] || 0) + 1; return `${prefix}/${year}/${String(map[year]).padStart(4, '0')}`; };
const invoiceNo = (y) => nextNo(inv.year, y, 'INV');
const receiptNo = (y) => nextNo(inv.rcpt, y, 'RCPT');
let apiKeyPlain = '';

const studentsBy = (pred) => STUDENTS.filter(pred);
const ENROLLED = studentsBy((s) => s.plan.kind !== 'applicant');
const JUL_MBA = studentsBy((s) => s.plan.kind === 'active' && s.plan.program === 'MBA');
const JUL_MCA = studentsBy((s) => s.plan.kind === 'active' && s.plan.program === 'MCA');
const JAN_MBA = studentsBy((s) => s.plan.kind === 'examcycle');
const GRADS = studentsBy((s) => s.plan.kind === 'graduate');
const APPLICANTS = studentsBy((s) => s.plan.kind === 'applicant');
const paceP = (s) => (s.pace === 'fast' ? 0.88 : s.pace === 'slow' ? 0.42 : 0.68);

// =====================================================================
// 1. Auth users
// =====================================================================
async function ensureAuthUsers() {
  const wanted = [...STAFF.map((s) => ({ key: s.key, email: s.email, name: s.name })), ...STUDENTS.map((s) => ({ key: s.key, email: s.email, name: s.name }))];
  const existing = new Map();
  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error('listUsers: ' + error.message);
    for (const u of data.users) existing.set((u.email || '').toLowerCase(), u.id);
    if (data.users.length < 1000) break;
  }
  let created = 0, reused = 0;
  for (const w of wanted) {
    let id = existing.get(w.email.toLowerCase());
    if (id) {
      reused++;
      // SEED_RESET_PASSWORDS=1 re-applies the demo password to existing users (slow: one admin call per user)
      if (process.env.SEED_RESET_PASSWORDS === '1') {
        const { error } = await supabase.auth.admin.updateUserById(id, { password: PASSWORD, email_confirm: true, user_metadata: { full_name: w.name } });
        if (error) throw new Error(`updateUser ${w.email}: ${error.message}`);
      }
    } else {
      const { data, error } = await supabase.auth.admin.createUser({ email: w.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: w.name } });
      if (error) throw new Error(`createUser ${w.email}: ${error.message}`);
      id = data.user.id; created++;
    }
    U[w.key] = id;
  }
  // make sure the profile row exists even if the trigger was missing when the user was created
  await db.query(`insert into public.profiles (id, email, full_name) select u.id, u.email, coalesce(u.raw_user_meta_data->>'full_name','') from auth.users u where u.email = any($1) on conflict (id) do nothing`, [wanted.map((w) => w.email)]);
  log(`auth users: ${created} created, ${reused} reused`);
}

// =====================================================================
// 2. Clean previous demo data (dependency order; programs cascade the rest)
// =====================================================================
async function cleanDemoData() {
  const ids = Object.values(U);
  const codes = PROGRAMS.map((p) => p.code);
  const q = (sql) => db.query(sql, sql.includes('$2') ? [ids, codes] : sql.includes('$1') ? [ids] : []);
  await q(`delete from public.activity_logs where user_id = any($1)`);
  await q(`delete from public.notifications where user_id = any($1)`);
  await q(`delete from public.badges where student_id = any($1)`);
  await q(`delete from public.support_tickets where user_id = any($1)`);
  await q(`delete from public.chat_messages where sender_id = any($1)`);
  await q(`delete from public.journals where student_id = any($1)`);
  await q(`delete from public.content_progress where student_id = any($1)`);
  await q(`delete from public.content_feedback where student_id = any($1)`);
  await q(`delete from public.quiz_attempts where student_id = any($1)`);
  await q(`delete from public.submissions where student_id = any($1)`);
  await q(`delete from public.attendance where student_id = any($1)`);
  await q(`delete from public.exam_attempts where student_id = any($1)`);
  await q(`delete from public.exam_registrations where student_id = any($1)`);
  await q(`delete from public.feedback_forms where student_id = any($1)`);
  await q(`delete from public.refunds where student_id = any($1)`);
  await q(`delete from public.payments where student_id = any($1)`);
  await q(`delete from public.invoices where student_id = any($1)`);
  await q(`delete from public.enrolments where student_id = any($1) or program_id in (select id from public.programs where code = any($2))`);
  await q(`delete from public.applications where user_id = any($1) or program_id in (select id from public.programs where code = any($2))`);
  await q(`delete from public.status_transitions where entity_id not in (select id from public.applications) and entity_id not in (select id from public.enrolments)`);
  await q(`delete from public.mentor_interactions where mentor_id = any($1) or student_id = any($1)`);
  await q(`delete from public.mentor_assignments where mentor_id = any($1) or student_id = any($1)`);
  await q(`delete from public.forum_posts where author_id = any($1)`);
  await q(`delete from public.forum_threads where author_id = any($1)`);
  await q(`delete from public.groups where created_by = any($1) or batch_id in (select b.id from public.batches b join public.programs p on p.id = b.program_id where p.code = any($2)) or (type = 'community' and name = 'Cross-program Learning Community')`);
  await q(`delete from public.announcements where created_by = any($1)`);
  await q(`delete from public.course_reviews where reviewer_id = any($1)`);
  await db.query(`delete from public.programs where code = any($1)`, [codes]);
  await q(`delete from public.api_keys where name = 'ERP integration'`);
  log('cleaned previous demo rows');
}

// =====================================================================
// 3. Profiles
// =====================================================================
async function seedProfiles() {
  const rowsOut = [];
  for (const s of STAFF) {
    rowsOut.push({ id: U[s.key], roles: s.roles, full_name: s.name, email: s.email, mobile: s.mobile, photo_url: `https://i.pravatar.cc/150?u=${s.email}`, gender: s.gender,
      address: j({ city: 'Cuttack', state: 'Odisha', pin: '754006', line1: 'Sri Sri University, Ward No. 3, Sandhapur' }), mfa_enrolled: true, aadhaar_verified: true, aadhaar_ref: `AADHAAR-OK-${sha256(s.email).slice(0, 12)}`,
      identity_provider: 'email', last_login_at: daysAgo(int(0, 3), int(0, 12)), is_active: true, low_bandwidth: false, dob: null, category: null });
  }
  for (const s of STUDENTS) {
    const enrolled = s.plan.kind !== 'applicant';
    const lastLogin = s.staleLogin ? daysAgo(int(16, 26), int(0, 20)) : s.plan.kind === 'graduate' ? daysAgo(int(5, 12)) : daysAgo(int(0, 9), int(0, 20));
    rowsOut.push({ id: U[s.key], roles: enrolled ? ['student'] : ['applicant'], full_name: s.name, email: s.email, mobile: s.mobile, photo_url: `https://i.pravatar.cc/150?u=${s.email}`, gender: s.gender,
      address: j({ city: s.city, state: s.city === 'Kolkata' ? 'West Bengal' : ['Hyderabad', 'Visakhapatnam'].includes(s.city) ? 'Andhra Pradesh / Telangana' : s.city === 'Pune' ? 'Maharashtra' : 'Odisha', pin: String(750000 + s.n * 13), line1: `${s.n * 7} Lane ${s.n % 9 + 1}` }),
      mfa_enrolled: false, aadhaar_verified: enrolled, aadhaar_ref: enrolled ? `AADHAAR-OK-${sha256(s.email).slice(0, 12)}` : null, identity_provider: 'email',
      last_login_at: lastLogin, is_active: true, low_bandwidth: s.n % 9 === 0, dob: s.dob, category: s.category });
  }
  await db.query(`update public.profiles p set roles = (select array_agg(x)::public.user_role[] from jsonb_array_elements_text(r.roles) x), full_name = r.full_name, email = r.email, mobile = r.mobile, photo_url = r.photo_url,
      gender = r.gender, address = r.address, mfa_enrolled = r.mfa_enrolled, aadhaar_verified = r.aadhaar_verified, aadhaar_ref = r.aadhaar_ref, identity_provider = r.identity_provider,
      last_login_at = r.last_login_at, is_active = r.is_active, low_bandwidth = r.low_bandwidth, dob = r.dob, category = r.category
    from jsonb_to_recordset($1::jsonb) as r(id uuid, roles jsonb, full_name text, email text, mobile text, photo_url text, gender text, address jsonb, mfa_enrolled boolean, aadhaar_verified boolean, aadhaar_ref text, identity_provider text, last_login_at timestamptz, is_active boolean, low_bandwidth boolean, dob date, category text)
    where p.id = r.id`, [j(rowsOut.map((r) => ({ ...r, address: JSON.parse(r.address) })))]);
  count('profiles', rowsOut.length);
  log(`profiles updated: ${rowsOut.length}`);
}

// =====================================================================
// 4. Programs, semesters, batches, batch_semesters, fee heads, calendar
// =====================================================================
async function seedPrograms() {
  for (const p of PROGRAMS) {
    const per = p.fee_total / p.instalments;
    const fee_structure = { currency: 'INR', total: p.fee_total, instalments: Array.from({ length: p.instalments }, (_, i) => ({ no: i + 1, label: `Semester ${i + 1} fee`, amount: per, due_days: i === 0 ? 7 : 15 })) };
    const degree_rules = { all_semesters_passed: true, project_required: false, no_dues: true, min_duration_semesters: p.duration_semesters };
    const r = await one(db, `insert into public.programs (code, name, level, duration_semesters, total_credits, fee_structure, eligibility_criteria, degree_rules, description, image_url, active)
      values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9,null,true)
      on conflict (code) do update set name = excluded.name, level = excluded.level, duration_semesters = excluded.duration_semesters, total_credits = excluded.total_credits,
        fee_structure = excluded.fee_structure, eligibility_criteria = excluded.eligibility_criteria, degree_rules = excluded.degree_rules, description = excluded.description returning id`,
      [p.code, p.name, p.level, p.duration_semesters, p.total_credits, j(fee_structure), j(p.eligibility_criteria), j(degree_rules), p.description]);
    PROG[p.code] = { ...p, id: r.id, fee_structure };
    const sems = await insertMany(db, 'semesters', ['program_id', 'number', 'credits_required'],
      Array.from({ length: p.duration_semesters }, (_, i) => ({ program_id: r.id, number: i + 1, credits_required: p.per_sem_credits })), { returning: ['id', 'number'] });
    for (const s of sems) SEM[`${p.code}:${s.number}`] = s.id;
    await insertMany(db, 'fee_heads', ['program_id', 'name', 'amount', 'semester', 'instalment_no', 'due_days'],
      fee_structure.instalments.map((i) => ({ program_id: r.id, name: `${p.code} ${i.label}`, amount: i.amount, semester: i.no, instalment_no: i.no, due_days: i.due_days })));
    count('fee_heads', p.instalments);
  }
  count('programs', PROGRAMS.length);
  // batches
  const batchRows = [];
  for (const b of BATCHES) for (const code of b.programs) batchRows.push({ program_id: PROG[code].id, intake_label: b.label, start_date: b.start, end_date: b.end ?? null, status: b.status, code });
  const bres = await insertMany(db, 'batches', ['program_id', 'intake_label', 'start_date', 'end_date', 'status'], batchRows, { returning: ['id', 'program_id', 'intake_label', 'start_date', 'status'] });
  for (const b of bres) { const code = PROGRAMS.find((p) => PROG[p.code].id === b.program_id).code; BATCH[`${code}:${b.intake_label}`] = { ...b, code }; }
  count('batches', bres.length);
  // batch_semesters: Jan-2026 -> sem 1 & 2; Jul-2026 -> sem 1; Jan-2023 BBA -> all 6 (completed)
  const bsRows = [];
  for (const b of Object.values(BATCH)) {
    const n = b.intake_label === 'Jan-2026' ? 2 : b.intake_label === 'Jul-2026' ? 1 : PROG[b.code].duration_semesters;
    for (let s = 1; s <= n; s++) {
      const w = semesterWindow(b.intake_label === 'Jan-2026' ? '2026-01-15' : b.intake_label === 'Jul-2026' ? '2026-07-15' : '2023-01-15', s);
      bsRows.push({ batch_id: b.id, semester_id: SEM[`${b.code}:${s}`], start_date: w.start, end_date: w.end, exam_window_start: w.exam_start, exam_window_end: w.exam_end,
        results_published_at: b.intake_label === 'Jan-2023' ? ist(addDays(new Date(w.exam_end), 10).toISOString().slice(0, 10), '10:00') : null, key: `${b.code}:${b.intake_label}:${s}` });
    }
  }
  const bsRes = await insertMany(db, 'batch_semesters', ['batch_id', 'semester_id', 'start_date', 'end_date', 'exam_window_start', 'exam_window_end', 'results_published_at'], bsRows, { returning: ['id'] });
  bsRes.forEach((r, i) => { BSEM[bsRows[i].key] = r.id; });
  count('batch_semesters', bsRes.length);
  // academic calendar for both MBA batches (+ MCA/BBA semester markers)
  const cal = [];
  const holidays = [['2026-08-15', null, 'Independence Day'], ['2026-10-02', null, 'Gandhi Jayanti'], ['2026-10-20', '2026-10-22', 'Durga Puja'], ['2026-01-26', null, 'Republic Day'], ['2026-03-04', null, 'Holi'], ['2026-11-11', null, 'Diwali']];
  for (const label of ['Jan-2026', 'Jul-2026']) {
    for (const code of ['MBA', 'MCA', 'BBA']) {
      const b = BATCH[`${code}:${label}`];
      for (const [d, e, t] of holidays) if (d >= b.start_date) cal.push({ batch_id: b.id, program_id: null, event_type: 'holiday', title: t, date: d, end_date: e, notify_before_days: 1 });
      const n = label === 'Jan-2026' ? 2 : 1;
      for (let s = 1; s <= n; s++) {
        const w = semesterWindow(label === 'Jan-2026' ? '2026-01-15' : '2026-07-15', s);
        cal.push({ batch_id: b.id, program_id: null, event_type: 'semester_start', title: `Semester ${s} begins`, date: w.start, end_date: null, notify_before_days: 3 });
        cal.push({ batch_id: b.id, program_id: null, event_type: 'semester_end', title: `Semester ${s} ends`, date: w.end, end_date: null, notify_before_days: 7 });
        cal.push({ batch_id: b.id, program_id: null, event_type: 'exam', title: `Term-end examination window (Semester ${s})`, date: w.exam_start, end_date: w.exam_end, notify_before_days: 14 });
        cal.push({ batch_id: b.id, program_id: null, event_type: 'deadline', title: `Exam registration closes (Semester ${s})`, date: ymd(addDays(new Date(w.exam_start), -12)), end_date: null, notify_before_days: 3 });
      }
    }
  }
  await insertMany(db, 'academic_calendar', ['batch_id', 'program_id', 'event_type', 'title', 'date', 'end_date', 'notify_before_days'], cal);
  count('academic_calendar', cal.length);
  log(`programs ${PROGRAMS.length}, batches ${bres.length}, batch_semesters ${bsRes.length}, calendar ${cal.length}`);
}

// =====================================================================
// 5. Subjects, curriculum, content, question bank, quizzes, assignments, forums
// =====================================================================
async function seedCurriculum() {
  const published = ist('2026-07-01', '09:00');
  const subjectRows = [];
  const defs = [['MBA', MBA_SUBJECTS, 4], ['MCA', MCA_SUBJECTS, 4], ['BBA', BBA_SUBJECTS, null]];
  const bbaCredits = [4, 4, 3, 3, 3, 3];
  for (const [code, list, cr] of defs) list.forEach((s, i) => subjectRows.push({ program_id: PROG[code].id, semester_id: SEM[`${code}:1`], code: s.code, name: s.name, credits: cr ?? bbaCredits[i], type: 'core', description: s.description ?? `${s.name} — semester 1 core subject of the ${code} programme.`, image_url: null, _def: s, _prog: code }));
  const sres = await insertMany(db, 'subjects', ['program_id', 'semester_id', 'code', 'name', 'credits', 'type', 'description', 'image_url'], subjectRows, { returning: ['id', 'code'] });
  sres.forEach((r, i) => { SUBJ[r.code] = { id: r.id, program: subjectRows[i]._prog, def: subjectRows[i]._def, faculty_id: U[subjectRows[i]._def.faculty], name: subjectRows[i]._def.name, chapters: [] }; });
  count('subjects', sres.length);

  // subject_faculty for every batch of the program
  const sf = [];
  for (const s of Object.values(SUBJ)) for (const b of Object.values(BATCH)) if (b.code === s.program) sf.push({ subject_id: s.id, batch_id: b.id, faculty_id: s.faculty_id });
  await insertMany(db, 'subject_faculty', ['subject_id', 'batch_id', 'faculty_id'], sf);
  count('subject_faculty', sf.length);

  // modules
  const modRows = [];
  for (const s of Object.values(SUBJ)) s.def.modules.forEach(([title, chapters], mi) => modRows.push({ subject_id: s.id, order: mi + 1, title, description: `${title}: ${chapters.join(', ')}.`, _s: s.def.code, _chapters: chapters }));
  const mres = await insertMany(db, 'modules', ['subject_id', 'order', 'title', 'description'], modRows, { returning: ['id'] });
  count('modules', mres.length);

  // chapters, one module at a time (prerequisite chains need the previous id)
  const chapterRows = [];
  mres.forEach((m, i) => {
    const mod = modRows[i];
    mod._chapters.forEach((title, ci) => chapterRows.push({ module_id: m.id, order: ci + 1, title, prerequisite_chapter_id: null, unlock_rule: j({ type: 'prev_quiz_passed' }), estimated_hours: 2 + (ci % 2), _s: mod._s, _m: mod.order, _mt: mod.title, _ci: ci }));
  });
  const cres = await insertMany(db, 'chapters', ['module_id', 'order', 'title', 'prerequisite_chapter_id', 'unlock_rule', 'estimated_hours'], chapterRows, { returning: ['id'] });
  const prereq = [];
  cres.forEach((c, i) => {
    const ch = { id: c.id, title: chapterRows[i].title, moduleTitle: chapterRows[i]._mt, moduleNo: chapterRows[i]._m, order: chapterRows[i].order, items: {} };
    SUBJ[chapterRows[i]._s].chapters.push(ch);
    if (chapterRows[i]._ci > 0) prereq.push([c.id, cres[i - 1].id]);
  });
  await db.query(`update public.chapters c set prerequisite_chapter_id = m.pre from (select unnest($1::uuid[]) id, unnest($2::uuid[]) pre) m where c.id = m.id`, [prereq.map((x) => x[0]), prereq.map((x) => x[1])]);
  count('chapters', cres.length);

  // content items
  const items = [];
  for (const s of Object.values(SUBJ)) {
    const full = s.program === 'MBA';
    s.chapters.forEach((ch, idx) => {
      const base = `U${ch.moduleNo}-${ch.title}`;
      items.push({ chapter_id: ch.id, type: 'video', title: `${base}-01`, order: 1, primary_url: VIDEO_PRIMARY, backup_url: VIDEO_BACKUPS[idx % VIDEO_BACKUPS.length], file_ref: null, is_downloadable: false, published_at: published, duration_seconds: 1800,
        transcript: null, video_index: j([{ t: 0, label: 'Intro' }, { t: 300, label: 'Core concepts' }, { t: 900, label: 'Example' }, { t: 1500, label: 'Summary' }]), created_by: s.faculty_id, _s: s.def.code, _ch: ch, _k: 'video' });
      if (full) items.push({ chapter_id: ch.id, type: 'pdf', title: `${base}-02`, order: 2, primary_url: SAMPLE_PDF, backup_url: null, file_ref: null, is_downloadable: true, published_at: published, duration_seconds: null, transcript: null, video_index: j([]), created_by: s.faculty_id, _s: s.def.code, _ch: ch, _k: 'pdf' });
      items.push({ chapter_id: ch.id, type: 'reading', title: `${base}-${full ? '03' : '02'}`, order: full ? 3 : 2, primary_url: null, backup_url: null, file_ref: null, is_downloadable: true, published_at: published, duration_seconds: 900, transcript: readingText(s.name, ch.title), video_index: j([]), created_by: s.faculty_id, _s: s.def.code, _ch: ch, _k: 'reading' });
    });
  }
  const ires = await insertMany(db, 'content_items', ['chapter_id', 'type', 'title', 'order', 'primary_url', 'backup_url', 'file_ref', 'is_downloadable', 'published_at', 'duration_seconds', 'transcript', 'video_index', 'created_by'], items, { returning: ['id'] });
  ires.forEach((r, i) => { items[i]._ch.items[items[i]._k] = r.id; });
  await insertMany(db, 'content_versions', ['content_item_id', 'version', 'primary_url', 'backup_url', 'changed_by', 'change_note'], ires.map((r, i) => ({ content_item_id: r.id, version: 1, primary_url: items[i].primary_url, backup_url: items[i].backup_url, changed_by: items[i].created_by, change_note: 'Initial upload' })));
  count('content_items', ires.length); count('content_versions', ires.length);

  // question bank (MBA subjects)
  for (const code of MBA_SUBJECTS.map((s) => s.code)) {
    const s = SUBJ[code];
    const qs = generateQuestions(s.def, s.chapters).map((q) => ({ subject_id: s.id, chapter_id: q.chapter_id, type: q.type, difficulty: q.difficulty, body: j(q.body), answer: j(q.answer), marks: q.marks, tags: q.tags, created_by: s.faculty_id, _q: q }));
    const qres = await insertMany(db, 'question_bank', ['subject_id', 'chapter_id', 'type', 'difficulty', 'body', 'answer', 'marks', 'tags', 'created_by'], qs, { returning: ['id'] });
    QB[code] = qres.map((r, i) => ({ id: r.id, ...qs[i]._q }));
  }
  count('question_bank', Object.values(QB).reduce((a, b) => a + b.length, 0));

  // quizzes: one per chapter + one embedded in-video quiz for the first chapter of each subject
  const quizRows = [];
  for (const code of Object.keys(QB)) {
    const s = SUBJ[code];
    const objective = QB[code].filter((q) => ['mcq', 'true_false', 'match', 'short'].includes(q.type));
    const mcq = QB[code].filter((q) => q.type === 'mcq');
    s.chapters.forEach((ch, idx) => {
      quizRows.push({ chapter_id: ch.id, subject_id: s.id, title: `${ch.title} – Chapter quiz`, selection_rules: j({ count: 5, difficulty: { easy: 2, medium: 2, hard: 1 } }), question_ids: sample(objective, 5).map((q) => q.id), randomise: true, attempts_allowed: 3, pass_percent: 40, time_limit_minutes: 15, is_embedded_in_video: false, video_timestamp: null, content_item_id: null, published: true, created_by: s.faculty_id, _ch: ch.id, _embedded: false });
      if (idx === 0) quizRows.push({ chapter_id: ch.id, subject_id: s.id, title: `${ch.title} – In-video check`, selection_rules: j({ count: 2 }), question_ids: mcq.slice(0, 2).map((q) => q.id), randomise: false, attempts_allowed: 3, pass_percent: 40, time_limit_minutes: null, is_embedded_in_video: true, video_timestamp: 300, content_item_id: ch.items.video, published: true, created_by: s.faculty_id, _ch: ch.id, _embedded: true });
    });
  }
  const qzres = await insertMany(db, 'quizzes', ['chapter_id', 'subject_id', 'title', 'selection_rules', 'question_ids', 'randomise', 'attempts_allowed', 'pass_percent', 'time_limit_minutes', 'is_embedded_in_video', 'video_timestamp', 'content_item_id', 'published', 'created_by'], quizRows, { returning: ['id'] });
  qzres.forEach((r, i) => { if (!quizRows[i]._embedded) QUIZ[quizRows[i]._ch] = { id: r.id, question_ids: quizRows[i].question_ids }; });
  count('quizzes', qzres.length);

  // assignments: 2 per MBA subject (one past-due, one future)
  const asg = [];
  for (const code of Object.keys(QB)) {
    const s = SUBJ[code];
    const rubric = j([{ criterion: 'Understanding of concepts', max: 30 }, { criterion: 'Application and analysis', max: 40 }, { criterion: 'Structure and presentation', max: 30 }]);
    asg.push({ subject_id: s.id, chapter_id: s.chapters[2].id, title: `${code} Assignment 1 – ${s.chapters[1].title}`, instructions: `Write a 1,500-word analytical note on "${s.chapters[1].title}" using an Indian company as the case. Cite at least three sources. Upload as PDF.`, rubric, due_at: ist(ymd(daysAgo(18)), '23:59'), max_marks: 100, created_by: s.faculty_id, _code: code, _k: 'past' });
    asg.push({ subject_id: s.id, chapter_id: s.chapters[5].id, title: `${code} Assignment 2 – ${s.chapters[4].title}`, instructions: `Prepare a 10-slide deck (PDF export) applying "${s.chapters[4].title}" to a business of your choice. Include a one-page reflection.`, rubric, due_at: ist(ymd(daysFromNow(25)), '23:59'), max_marks: 100, created_by: s.faculty_id, _code: code, _k: 'future' });
  }
  const ares = await insertMany(db, 'assignments', ['subject_id', 'chapter_id', 'title', 'instructions', 'rubric', 'due_at', 'max_marks', 'created_by'], asg, { returning: ['id'] });
  ares.forEach((r, i) => { ASSIGN[asg[i]._code] = ASSIGN[asg[i]._code] || {}; ASSIGN[asg[i]._code][asg[i]._k] = { id: r.id, due_at: asg[i].due_at }; });
  count('assignments', ares.length);

  // forum threads + posts (MBA subjects, Jul-2026 students)
  const threads = [];
  for (const code of Object.keys(QB)) {
    const s = SUBJ[code];
    threads.push({ subject_id: s.id, group_id: null, title: `Welcome to ${s.name} – introduce yourself`, body: `Tell us where you are from and what you hope to learn in ${s.name}. I will pin the best questions each week.`, author_id: s.faculty_id, pinned: true, locked: false, likes: int(3, 15), reply_count: 0, created_at: ist('2026-07-16', '18:30'), _s: s });
    threads.push({ subject_id: s.id, group_id: null, title: `Doubt: ${s.chapters[1].title}`, body: `In the video for ${s.chapters[1].title}, around the 15-minute mark, I could not follow how the example maps to the framework. Could someone explain with another example?`, author_id: U[pick(JUL_MBA).key], pinned: false, locked: false, likes: int(0, 6), reply_count: 0, created_at: daysAgo(int(3, 20)), _s: s });
  }
  const tres = await insertMany(db, 'forum_threads', ['subject_id', 'group_id', 'title', 'body', 'author_id', 'pinned', 'locked', 'likes', 'reply_count', 'created_at'], threads, { returning: ['id'] });
  const posts = [];
  tres.forEach((t, i) => {
    const th = threads[i];
    const n = int(2, 4);
    for (let k = 0; k < n; k++) {
      const st = pick(JUL_MBA);
      posts.push({ thread_id: t.id, author_id: U[st.key], parent_id: null, body: th.pinned ? `Hi all, I am ${st.name} from ${st.city}. Looking forward to ${th._s.name}!` : `I had the same doubt. Re-watching from the "Example" index point helped me — the ${th._s.def.terms[k % th._s.def.terms.length]} is the key.`, likes: int(0, 5), faculty_pinned: false, created_at: new Date(th.created_at.getTime() + (k + 1) * 3 * HOUR) });
    }
    posts.push({ thread_id: t.id, author_id: th._s.faculty_id, parent_id: null, body: th.pinned ? 'Welcome everyone! Please keep questions specific to a chapter so others can find them.' : `Good question. Think of it this way: the framework is the lens, the example is the object. I have added a worked example to the chapter reading.`, likes: int(2, 9), faculty_pinned: !th.pinned, created_at: new Date(th.created_at.getTime() + (n + 2) * 3 * HOUR) });
  });
  await insertMany(db, 'forum_posts', ['thread_id', 'author_id', 'parent_id', 'body', 'likes', 'faculty_pinned', 'created_at'], posts);
  await db.query(`update public.forum_threads t set reply_count = (select count(*) from public.forum_posts p where p.thread_id = t.id) where t.id = any($1)`, [tres.map((t) => t.id)]);
  count('forum_threads', tres.length); count('forum_posts', posts.length);
  log(`subjects ${sres.length}, chapters ${cres.length}, content ${ires.length}, questions ${stats.question_bank}, quizzes ${qzres.length}, assignments ${ares.length}, forum ${tres.length}/${posts.length}`);
}

// =====================================================================
// 6. Applications + enrolments (through the real SQL functions)
// =====================================================================
const APP_DOCS = ['photo', 'signature', 'id_proof', 'marksheet_10', 'marksheet_12', 'graduation_marksheet'];
function applicationRow(s, code, label, status, extra = {}) {
  const b = BATCH[`${code}:${label}`];
  return {
    program_id: PROG[code].id, batch_id: b.id, user_id: U[s.key], email: s.email, mobile: s.mobile,
    applicant: j({ full_name: s.name, dob: s.dob, gender: s.gender, category: s.category, father_name: `Mr. ${s.name.split(' ').slice(-1)[0]} (father)`, nationality: 'Indian', address: { city: s.city, state: 'Odisha' } }),
    academic_history: j([{ level: '10', board: 'CBSE', year: 2013 + (s.n % 5), percent: 70 + (s.n % 20) }, { level: '12', board: 'CHSE Odisha', year: 2015 + (s.n % 5), percent: 65 + (s.n % 25) }, ...(code === 'BBA' ? [] : [{ level: 'graduation', university: 'Utkal University', degree: 'B.Com', year: 2018 + (s.n % 5), percent: 58 + (s.n % 30) }])]),
    documents: j(Object.fromEntries(APP_DOCS.map((d) => [d, `application-docs/${U[s.key]}/${d}.pdf`]))),
    email_verified_at: extra.at ?? null, mobile_verified_at: extra.at ?? null, aadhaar_verified: true, aadhaar_ref: `AADHAAR-OK-${sha256(s.email).slice(0, 12)}`,
    consent_accepted_at: extra.at ?? null, privacy_version: '1.0', eligibility_check: j({ eligible: true, checked: ['min_graduation_percent'], note: 'Auto-check passed' }),
    status, current_step: status === 'DRAFT' ? 2 : 6, submitted_at: extra.at ?? null, created_at: extra.at ?? new Date(),
  };
}
const APP_COLS = ['program_id', 'batch_id', 'user_id', 'email', 'mobile', 'applicant', 'academic_history', 'documents', 'email_verified_at', 'mobile_verified_at', 'aadhaar_verified', 'aadhaar_ref', 'consent_accepted_at', 'privacy_version', 'eligibility_check', 'status', 'current_step', 'submitted_at', 'created_at'];

async function backdateTransitions(entityType, entityIds, map, extra = '') {
  // map: to_status -> Date ; applies created_at to transitions of the given entities
  for (const [to, at] of Object.entries(map)) {
    await db.query(`update public.status_transitions set created_at = $3 where entity_type = $1 and entity_id = any($2) and to_status = $4 ${extra}`, [entityType, entityIds, at, to]);
  }
}

async function seedAdmissions() {
  const admin = U.admin;
  // --- applicants only ---
  const appRows = APPLICANTS.map((s) => applicationRow(s, s.plan.program, s.plan.batch, 'DRAFT', { at: daysAgo(int(5, 20)) }));
  const ares = await insertMany(db, 'applications', APP_COLS, appRows, { returning: ['id', 'tracking_id'] });
  let script = '';
  const chain = ['APPLICANT', 'VERIFIED', 'SHORTLISTED', 'FEE_PAID'];
  APPLICANTS.forEach((s, i) => {
    const upto = chain.indexOf(s.plan.appStatus);
    for (let k = 0; k <= upto; k++) script += `select public.transition_application(${lit(ares[i].id)}, ${lit(chain[k])}::public.application_status, ${lit(['Application submitted online', 'Documents verified by OL cell', 'Shortlisted – eligibility confirmed', 'Admission fee received'][k])}, ${lit(k === 0 ? U[s.key] : admin)});\n`;
  });
  await db.query(script);
  // documents for applicants
  await insertMany(db, 'application_documents', ['application_id', 'type', 'file_ref', 'verification_status', 'verifier_id', 'remark'],
    ares.flatMap((a, i) => APP_DOCS.map((d, k) => ({ application_id: a.id, type: d, file_ref: `application-docs/${U[APPLICANTS[i].key]}/${d}.pdf`, verification_status: APPLICANTS[i].plan.appStatus === 'APPLICANT' ? 'pending' : k === 4 && APPLICANTS[i].plan.appStatus === 'VERIFIED' ? 'reupload_requested' : 'accepted', verifier_id: APPLICANTS[i].plan.appStatus === 'APPLICANT' ? null : admin, remark: k === 4 && APPLICANTS[i].plan.appStatus === 'VERIFIED' ? 'Scan is blurred, please re-upload' : null }))));
  // Sample files so the admissions document previewer works in demos (one labelled PDF per applicant document).
  {
    const req = (await import('node:module')).createRequire(join(ROOT, 'packages', 'pdf', 'package.json'));
    const { PDFDocument, StandardFonts, rgb } = req('pdf-lib');
    const label = { photo: 'Passport photo', signature: 'Signature', id_proof: 'ID proof', marksheet_10: '10th marksheet', marksheet_12: '12th marksheet', marksheet_grad: 'Graduation marksheet', category_cert: 'Category certificate' };
    for (let i = 0; i < ares.length; i++) {
      for (const d of APP_DOCS) {
        const doc = await PDFDocument.create();
        const page = doc.addPage([420, 300]);
        const bold = await doc.embedFont(StandardFonts.HelveticaBold);
        const font = await doc.embedFont(StandardFonts.Helvetica);
        page.drawRectangle({ x: 0, y: 250, width: 420, height: 50, color: rgb(0.604, 0.231, 0.18) });
        page.drawText('SAMPLE DOCUMENT - demo data', { x: 20, y: 268, size: 14, font: bold, color: rgb(1, 1, 1) });
        page.drawText(label[d] ?? d, { x: 20, y: 200, size: 22, font: bold, color: rgb(0.16, 0.1, 0.08) });
        page.drawText(`Applicant: ${APPLICANTS[i].name ?? APPLICANTS[i].key}`, { x: 20, y: 165, size: 12, font });
        page.drawText(`Tracking ID: ${ares[i].tracking_id ?? ''}`, { x: 20, y: 145, size: 12, font });
        page.drawText('Generated by seed/seed.mjs for the admissions previewer.', { x: 20, y: 40, size: 9, font, color: rgb(0.45, 0.4, 0.38) });
        const bytes = await doc.save();
        const path = `application-docs/${U[APPLICANTS[i].key]}/${d}.pdf`;
        const { error } = await supabase.storage.from('application-docs').upload(path, bytes, { contentType: 'application/pdf', upsert: true });
        if (error) console.warn(`  sample upload failed for ${path}: ${error.message}`);
      }
    }
  }

  // FEE_PAID applicant: invoice + payment against the application
  const fp = APPLICANTS.find((s) => s.plan.appStatus === 'FEE_PAID');
  const fpApp = ares[APPLICANTS.indexOf(fp)];
  const inst = PROG[fp.plan.program].fee_structure.instalments[0];
  const [invc] = await insertMany(db, 'invoices', ['student_id', 'application_id', 'enrolment_id', 'invoice_no', 'description', 'line_items', 'amount', 'due_at', 'status', 'paid_at', 'created_at'],
    [{ student_id: U[fp.key], application_id: fpApp.id, enrolment_id: null, invoice_no: invoiceNo(2026), description: `${fp.plan.program} ${inst.label} (admission)`, line_items: j([{ head: inst.label, amount: inst.amount }]), amount: inst.amount, due_at: daysAgo(2), status: 'paid', paid_at: daysAgo(3), created_at: daysAgo(9) }], { returning: ['id'] });
  await insertMany(db, 'payments', ['invoice_id', 'student_id', 'gateway', 'order_id', 'payment_id', 'amount', 'status', 'receipt_no', 'raw', 'created_at'],
    [{ invoice_id: invc.id, student_id: U[fp.key], gateway: 'razorpay', order_id: `order_${hex(7)}`, payment_id: `pay_${hex(7)}`, amount: inst.amount, status: 'captured', receipt_no: receiptNo(2026), raw: j({ method: 'upi', vpa: 'student@okaxis', mock: true }), created_at: daysAgo(3) }]);
  count('applications', ares.length); count('application_documents', ares.length * APP_DOCS.length);

  // --- enrolled cohorts: application -> FEE_PAID -> enrol_from_application ---
  const cohorts = [
    { students: JAN_MBA, code: 'MBA', label: 'Jan-2026', applied: ist('2025-12-01', '10:00'), enrolled: ist('2026-01-10', '11:00'), active: ist('2026-01-15', '09:00') },
    { students: JUL_MBA, code: 'MBA', label: 'Jul-2026', applied: ist('2026-06-01', '10:00'), enrolled: ist('2026-07-10', '11:00'), active: ist('2026-07-15', '09:00') },
    { students: JUL_MCA, code: 'MCA', label: 'Jul-2026', applied: ist('2026-06-03', '10:00'), enrolled: ist('2026-07-11', '11:00'), active: ist('2026-07-15', '09:00') },
  ];
  for (const c of cohorts) {
    const appsC = c.students.map((s) => applicationRow(s, c.code, c.label, 'DRAFT', { at: c.applied }));
    const res = await insertMany(db, 'applications', APP_COLS, appsC, { returning: ['id'] });
    let sc = '';
    res.forEach((a, i) => {
      const s = c.students[i];
      chain.forEach((st, k) => { sc += `select public.transition_application(${lit(a.id)}, ${lit(st)}::public.application_status, ${lit(['Application submitted online', 'Documents verified by OL cell', 'Shortlisted – eligibility confirmed', 'Semester 1 fee received'][k])}, ${lit(k === 0 ? U[s.key] : admin)});\n`; });
      sc += `select public.enrol_from_application(${lit(a.id)}, ${lit(admin)});\n`;
    });
    await db.query(sc);
    await insertMany(db, 'application_documents', ['application_id', 'type', 'file_ref', 'verification_status', 'verifier_id'],
      res.flatMap((a, i) => APP_DOCS.map((d) => ({ application_id: a.id, type: d, file_ref: `application-docs/${U[c.students[i].key]}/${d}.pdf`, verification_status: 'accepted', verifier_id: admin }))));
    const appIds = res.map((a) => a.id);
    const enrs = await rows(db, `select e.* from public.enrolments e where e.application_id = any($1)`, [appIds]);
    for (const e of enrs) { const s = c.students.find((x) => U[x.key] === e.student_id); ENR[s.key] = e; }
    // backdate
    await db.query(`update public.applications set created_at = $2, submitted_at = $2, updated_at = $3 where id = any($1)`, [appIds, c.applied, c.enrolled]);
    await db.query(`update public.enrolments set created_at = $2, updated_at = $3 where application_id = any($1)`, [appIds, c.enrolled, c.active]);
    await backdateTransitions('application', appIds, { APPLICANT: c.applied, VERIFIED: addDays(c.applied, 3), SHORTLISTED: addDays(c.applied, 6), FEE_PAID: addDays(c.enrolled, -2), ENROLLED: c.enrolled });
    await backdateTransitions('enrolment', enrs.map((e) => e.id), { ENROLLED: c.enrolled, ACTIVE: c.active });
    await db.query(`update public.mentor_assignments set created_at = $2 where student_id = any($1)`, [c.students.map((s) => U[s.key]), c.enrolled]);
    count('applications', res.length); count('application_documents', res.length * APP_DOCS.length); count('enrolments', enrs.length);
  }

  // --- graduated / alumni (BBA Jan-2023, completed) inserted directly with historic dates ---
  const b = BATCH['BBA:Jan-2023'];
  const gradApps = GRADS.map((s) => applicationRow(s, 'BBA', 'Jan-2023', 'ENROLLED', { at: ist('2022-12-05', '10:00') }));
  const gres = await insertMany(db, 'applications', APP_COLS, gradApps, { returning: ['id'] });
  const enrRows = GRADS.map((s, i) => {
    const hist = ['ENROLLED', 'ACTIVE', 'EXAM_REGISTERED', 'RESULT_DECLARED', 'PROMOTED', 'DEGREE_ELIGIBLE', 'GRADUATED', ...(s.plan.status === 'ALUMNI' ? ['ALUMNI'] : [])];
    return { student_id: U[s.key], application_id: gres[i].id, program_id: PROG.BBA.id, batch_id: b.id, enrolment_id: `SSU/OL/BBA/2023/${String(i + 1).padStart(4, '0')}`, current_semester: 6, status: s.plan.status,
      status_history: j(hist.map((h, k) => ({ to: h, at: addDays(ist('2023-01-12', '11:00'), k * 150).toISOString(), by: admin }))), credits_earned: 120, cgpa: s.plan.status === 'GRADUATED' ? 8.12 : 7.64, workspace_email: s.email, created_at: ist('2023-01-12', '11:00') };
  });
  const eres = await insertMany(db, 'enrolments', ['student_id', 'application_id', 'program_id', 'batch_id', 'enrolment_id', 'current_semester', 'status', 'status_history', 'credits_earned', 'cgpa', 'workspace_email', 'created_at'], enrRows, { returning: ['id', 'student_id', 'enrolment_id', 'batch_id', 'program_id', 'status'] });
  eres.forEach((e, i) => { ENR[GRADS[i].key] = e; });
  // transitions for the historic path
  const tr = [];
  GRADS.forEach((s, i) => {
    tr.push({ entity_type: 'application', entity_id: gres[i].id, from_status: 'DRAFT', to_status: 'APPLICANT', actor_id: U[s.key], reason: 'Application submitted online', created_at: ist('2022-12-05', '10:00') });
    ['VERIFIED', 'SHORTLISTED', 'FEE_PAID', 'ENROLLED'].forEach((st, k) => tr.push({ entity_type: 'application', entity_id: gres[i].id, from_status: ['APPLICANT', 'VERIFIED', 'SHORTLISTED', 'FEE_PAID'][k], to_status: st, actor_id: admin, reason: ['Documents verified', 'Shortlisted', 'Fee received', 'Enrolment created'][k], created_at: ist('2022-12-10', '10:00').getTime() + k * 5 * DAY }));
    const chainE = [['ENROLLED', '2023-01-12', 'Enrolment created'], ['ACTIVE', '2023-01-15', 'Batch started']];
    for (let sem = 1; sem <= 6; sem++) {
      const w = semesterWindow('2023-01-15', sem);
      chainE.push(['EXAM_REGISTERED', ymd(addDays(new Date(w.exam_start), -15)), `Registered for semester ${sem} term-end exam`]);
      chainE.push(['RESULT_DECLARED', ymd(addDays(new Date(w.exam_end), 10)), `Results published for semester ${sem}`]);
      if (sem < 6) { chainE.push(['PROMOTED', ymd(addDays(new Date(w.exam_end), 11)), `Promoted to semester ${sem + 1}`]); chainE.push(['ACTIVE', ymd(addDays(new Date(w.exam_end), 12)), `Semester ${sem + 1} active`]); }
      else chainE.push(['DEGREE_ELIGIBLE', ymd(addDays(new Date(w.exam_end), 11)), 'All semesters complete']);
    }
    chainE.push(['GRADUATED', '2026-02-20', 'Degree conferred at the 2026 convocation']);
    if (s.plan.status === 'ALUMNI') chainE.push(['ALUMNI', '2026-03-01', 'Moved to alumni network']);
    chainE.forEach(([to, d, reason], k) => tr.push({ entity_type: 'enrolment', entity_id: eres[i].id, from_status: k === 0 ? null : chainE[k - 1][0], to_status: to, actor_id: admin, reason, created_at: ist(d, '10:00') }));
  });
  await insertMany(db, 'status_transitions', ['entity_type', 'entity_id', 'from_status', 'to_status', 'actor_id', 'reason', 'created_at'], tr.map((t) => ({ ...t, created_at: new Date(t.created_at) })));
  // mentor assignments + batch group via the SQL function / direct insert
  for (const s of GRADS) await db.query(`select public.assign_mentor($1, $2)`, [U[s.key], b.id]);
  const [grp] = await insertMany(db, 'groups', ['name', 'type', 'batch_id', 'created_by'], [{ name: 'BBA Jan-2023', type: 'batch', batch_id: b.id, created_by: admin }], { returning: ['id'] });
  await insertMany(db, 'group_members', ['group_id', 'user_id', 'role'], GRADS.map((s) => ({ group_id: grp.id, user_id: U[s.key], role: 'member' })));
  count('applications', gres.length); count('enrolments', eres.length); count('status_transitions', tr.length);
  log(`admissions: ${APPLICANTS.length} applicants, ${Object.keys(ENR).length} enrolments`);
}

// =====================================================================
// 7. Timetable, sessions, attendance
// =====================================================================
async function seedTimetable() {
  const mba = MBA_SUBJECTS.map((s) => SUBJ[s.code]);
  const grid = mba.map((s, i) => ({ day: i + 1, start: '18:00', end: '19:00', subject_id: s.id, faculty_id: s.faculty_id, provider: 'teams' }));
  const targets = [['MBA:Jul-2026:1', JUL_MBA], ['MBA:Jan-2026:1', JAN_MBA]];
  const now = new Date();
  const att = [];
  let total = 0;
  for (const [key, students] of targets) {
    const bs = BSEM[key];
    await db.query(`insert into public.timetable_templates (batch_semester_id, weekly_grid) values ($1, $2::jsonb) on conflict (batch_semester_id) do update set weekly_grid = excluded.weekly_grid`, [bs, j(grid)]);
    const r = await one(db, `select public.generate_sessions($1) as n`, [bs]);
    total += r.n;
    // past -> completed with recording; future -> join_url
    await db.query(`update public.sessions set status = 'completed', recording_url = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', teams_meeting_id = 'mock-' || substr(id::text, 1, 8), attendance_synced_at = ends_at + interval '30 minutes', join_url = 'https://teams.microsoft.com/l/meetup-join/mock/' || id where batch_semester_id = $1 and ends_at < now()`, [bs]);
    await db.query(`update public.sessions set status = 'scheduled', join_url = 'https://teams.microsoft.com/l/meetup-join/mock/' || id, teams_meeting_id = 'mock-' || substr(id::text, 1, 8) where batch_semester_id = $1 and ends_at >= now()`, [bs]);
    const done = await rows(db, `select id, starts_at, ends_at from public.sessions where batch_semester_id = $1 and status = 'completed' order by starts_at`, [bs]);
    for (const sess of done) {
      const sessionRate = 0.6 + rnd() * 0.35; // 60–95% present
      for (const s of students) {
        const p = s.plan.backlog ? sessionRate - 0.3 : s.pace === 'slow' ? sessionRate - 0.15 : s.pace === 'fast' ? Math.min(0.98, sessionRate + 0.1) : sessionRate;
        const present = chance(p);
        const joined = present ? new Date(sess.starts_at.getTime() + int(-3, 8) * MIN) : null;
        const dur = present ? int(35, 60) : 0;
        att.push({ session_id: sess.id, student_id: U[s.key], joined_at: joined, left_at: present ? new Date(joined.getTime() + dur * MIN) : null, duration_minutes: dur, present, source: 'teams_report' });
      }
    }
  }
  await insertMany(db, 'attendance', ['session_id', 'student_id', 'joined_at', 'left_at', 'duration_minutes', 'present', 'source'], att);
  count('attendance', att.length);
  // guarantee: a session TODAY 18:00–19:00 IST for MBA Jul-2026 and one starting in 10 minutes (Join button demo)
  const julBs = BSEM['MBA:Jul-2026:1'];
  const today = todayIST();
  const todayStart = ist(today, '18:00');
  const existing = await one(db, `select id from public.sessions where batch_semester_id = $1 and starts_at = $2`, [julBs, todayStart]);
  if (!existing) {
    const s = mba[0];
    await db.query(`insert into public.sessions (batch_semester_id, subject_id, faculty_id, title, starts_at, ends_at, provider, status, join_url) values ($1,$2,$3,$4,$5,$6,'teams', case when $6 < now() then 'completed' else 'scheduled' end, 'https://teams.microsoft.com/l/meetup-join/mock/' || gen_random_uuid())`,
      [julBs, s.id, s.faculty_id, `${s.name} – Revision class`, todayStart, ist(today, '19:00')]);
    total++;
  }
  const soon = new Date(Math.floor((now.getTime() + 10 * MIN) / MIN) * MIN);
  const s0 = mba[(int(0, 5))];
  await db.query(`insert into public.sessions (batch_semester_id, subject_id, faculty_id, title, starts_at, ends_at, provider, status, join_url) values ($1,$2,$3,$4,$5,$6,'teams','scheduled','https://teams.microsoft.com/l/meetup-join/mock/' || gen_random_uuid())`,
    [julBs, s0.id, s0.faculty_id, `${s0.name} – Doubt-clearing session (demo: starts in 10 min)`, soon, new Date(soon.getTime() + 60 * MIN)]);
  total++;
  // a few session chat messages on the most recent completed session
  const last = await one(db, `select id, starts_at from public.sessions where batch_semester_id = $1 and status = 'completed' order by starts_at desc limit 1`, [julBs]);
  if (last) {
    const msgs = ['Good evening sir', 'Audio is clear now, thanks', 'Could you repeat the last slide?', 'Will the recording be available tonight?', 'Thank you, very helpful session'];
    await insertMany(db, 'session_chat', ['session_id', 'user_id', 'message', 'created_at'], msgs.map((m, i) => ({ session_id: last.id, user_id: U[JUL_MBA[i * 3].key], message: m, created_at: new Date(last.starts_at.getTime() + (i * 9 + 2) * MIN) })));
    count('session_chat', msgs.length);
  }
  count('sessions', total); count('timetable_templates', targets.length);
  log(`sessions ${total} (attendance ${att.length})`);
}

// =====================================================================
// 8. Engagement: content progress, quiz attempts, submissions, feedback, journals, badges
// =====================================================================
async function seedEngagement() {
  const mbaCodes = MBA_SUBJECTS.map((s) => s.code);
  // ordered item list: chapter index across subjects (ch1 of every subject, then ch2 ...)
  const chaptersOrdered = [];
  for (let ci = 0; ci < 9; ci++) for (const code of mbaCodes) chaptersOrdered.push({ code, ch: SUBJ[code].chapters[ci] });
  const itemsOf = (ch) => [['video', ch.items.video, 1800], ['pdf', ch.items.pdf, 600], ['reading', ch.items.reading, 900]];

  const progress = [], attempts = [], feedback = [], badges = [];
  const studentsAll = [...JUL_MBA, ...JAN_MBA];
  for (const s of studentsAll) {
    const sid = U[s.key];
    const jan = s.plan.kind === 'examcycle';
    const fraction = jan ? 1 : s.pace === 'fast' ? 0.7 + rnd() * 0.2 : s.pace === 'slow' ? 0.05 + rnd() * 0.15 : 0.3 + rnd() * 0.3;
    const nChapters = Math.round(fraction * chaptersOrdered.length);
    const p = s.plan.backlog ? 0.4 : paceP(s);
    const start = jan ? ist('2026-01-20') : ist('2026-07-16');
    const end = jan ? ist('2026-06-15') : daysAgo(s.staleLogin ? 16 : 1);
    chaptersOrdered.forEach((entry, idx) => {
      if (idx > nChapters) return;
      const partial = idx === nChapters; // currently in progress
      const when = between(start, end);
      itemsOf(entry.ch).forEach(([type, id, dur], k) => {
        if (partial && k > 0) return;
        const completed = !partial;
        const watch = completed ? dur : int(120, dur - 60);
        progress.push({ student_id: sid, content_item_id: id, watch_seconds: watch, completed, last_position: type === 'video' ? (completed ? dur : watch) : 0, first_viewed_at: when, updated_at: new Date(when.getTime() + 2 * HOUR) });
        if (type === 'video' && completed && chance(0.25)) feedback.push({ content_item_id: id, student_id: sid, reaction: chance(0.85) ? 'like' : 'dislike', rating: int(3, 5), comment: chance(0.4) ? pick(['Clear explanation', 'Audio could be louder', 'Example was very useful', 'Please add subtitles', 'Too fast in the middle section']) : null, created_at: new Date(when.getTime() + 3 * HOUR) });
      });
      if (!partial) {
        const quiz = QUIZ[entry.ch.id];
        const qs = QB[entry.code].filter((q) => quiz.question_ids.includes(q.id));
        let tries = 0, passed = false;
        while (!passed && tries < 2) {
          tries++;
          const answers = {}; let score = 0, max = 0;
          for (const q of qs) { const [a, ok] = answerFor(q, p + (tries - 1) * 0.15, rnd); answers[q.id] = a; max += q.marks; if (ok) score += q.marks; }
          passed = max > 0 && (score / max) * 100 >= 40;
          const started = new Date(when.getTime() + (3 + tries) * HOUR);
          attempts.push({ quiz_id: quiz.id, student_id: sid, started_at: started, submitted_at: new Date(started.getTime() + int(4, 14) * MIN), question_ids: quiz.question_ids, answers: j(answers), score, max_score: max, passed, created_at: started });
        }
      }
    });
    badges.push({ student_id: sid, key: 'first_login', label: 'First login', awarded_at: start });
    if (nChapters > 0) badges.push({ student_id: sid, key: 'first_quiz', label: 'First quiz attempted', awarded_at: addDays(start, 2) });
    if (s.pace === 'fast' || jan) badges.push({ student_id: sid, key: '7_day_streak', label: '7-day learning streak', awarded_at: addDays(start, 9) });
  }
  // MCA students + grads: first_login badge and a little progress
  for (const s of [...JUL_MCA, ...GRADS]) {
    const sid = U[s.key];
    badges.push({ student_id: sid, key: 'first_login', label: 'First login', awarded_at: s.plan.kind === 'graduate' ? ist('2023-01-16') : ist('2026-07-16') });
    const subjects = (s.plan.program === 'MCA' ? MCA_SUBJECTS : BBA_SUBJECTS).map((x) => SUBJ[x.code]);
    for (const sub of subjects) for (const ch of sub.chapters) for (const [type, id] of [['video', ch.items.video], ['reading', ch.items.reading]]) {
      const done = s.plan.kind === 'graduate' || chance(0.5);
      const when = s.plan.kind === 'graduate' ? between(ist('2023-01-20'), ist('2023-06-01')) : between(ist('2026-07-16'), daysAgo(1));
      progress.push({ student_id: sid, content_item_id: id, watch_seconds: done ? (type === 'video' ? 1800 : 900) : int(100, 900), completed: done, last_position: 0, first_viewed_at: when, updated_at: when });
    }
  }
  await insertMany(db, 'content_progress', ['student_id', 'content_item_id', 'watch_seconds', 'completed', 'last_position', 'first_viewed_at', 'updated_at'], progress);
  await insertMany(db, 'quiz_attempts', ['quiz_id', 'student_id', 'started_at', 'submitted_at', 'question_ids', 'answers', 'score', 'max_score', 'passed', 'created_at'], attempts);
  await insertMany(db, 'content_feedback', ['content_item_id', 'student_id', 'reaction', 'rating', 'comment', 'created_at'], feedback);
  await insertMany(db, 'badges', ['student_id', 'key', 'label', 'awarded_at'], badges);
  count('content_progress', progress.length); count('quiz_attempts', attempts.length); count('content_feedback', feedback.length); count('badges', badges.length);

  // submissions: past assignment for Jul-2026 (most), both assignments for Jan-2026 (graded)
  const subs = [];
  let simId = 1000;
  for (const code of mbaCodes) {
    const a = ASSIGN[code];
    const faculty = SUBJ[code].faculty_id;
    for (const s of JUL_MBA) {
      if (s.pace === 'slow' && chance(0.6)) continue; // overdue (dropout-risk signal)
      if (s.staleLogin && chance(0.5)) continue;
      const submitted = between(addDays(a.past.due_at, -10), addDays(a.past.due_at, s.pace === 'slow' ? 2 : 0));
      const marks = Math.min(98, Math.round(45 + paceP(s) * 45 + int(-8, 8)));
      const graded = chance(0.75);
      subs.push({ assignment_id: a.past.id, student_id: U[s.key], file_ref: `submissions/${U[s.key]}/${code}-A1.pdf`, text_answer: null, submitted_at: submitted, attempt_no: 1, similarity_score: int(8, 35), similarity_report_url: `/faculty/turnitin/mock/${simId++}`,
        marks: graded ? marks : null, rubric_scores: j(graded ? { 'Understanding of concepts': Math.round(marks * 0.3), 'Application and analysis': Math.round(marks * 0.4), 'Structure and presentation': marks - Math.round(marks * 0.3) - Math.round(marks * 0.4) } : {}),
        feedback: graded ? pick(['Good analysis; tighten the conclusion.', 'Well structured. Cite primary sources next time.', 'Strong application of the framework.', 'Covers the basics; go deeper on limitations.']) : null, graded_by: graded ? faculty : null, graded_at: graded ? new Date(submitted.getTime() + 4 * DAY) : null });
    }
    for (const s of JAN_MBA) {
      const p = s.plan.backlog ? 0.35 : paceP(s);
      [['past', ist('2026-03-20')], ['future', ist('2026-05-25')]].forEach(([k, when], i) => {
        const marks = Math.round(30 + p * 60 + int(-6, 6));
        subs.push({ assignment_id: a[k].id, student_id: U[s.key], file_ref: `submissions/${U[s.key]}/${code}-A${i + 1}.pdf`, text_answer: null, submitted_at: when, attempt_no: 1, similarity_score: int(8, 35), similarity_report_url: `/faculty/turnitin/mock/${simId++}`,
          marks, rubric_scores: j({ 'Understanding of concepts': Math.round(marks * 0.3), 'Application and analysis': Math.round(marks * 0.4), 'Structure and presentation': marks - Math.round(marks * 0.3) - Math.round(marks * 0.4) }), feedback: 'Graded as part of semester 1 internal assessment.', graded_by: faculty, graded_at: addDays(when, 5) });
      });
    }
  }
  await insertMany(db, 'submissions', ['assignment_id', 'student_id', 'file_ref', 'text_answer', 'submitted_at', 'attempt_no', 'similarity_score', 'similarity_report_url', 'marks', 'rubric_scores', 'feedback', 'graded_by', 'graded_at'], subs);
  count('submissions', subs.length);

  // journals
  const journals = [];
  for (const s of sample(JUL_MBA, 6)) {
    const code = pick(mbaCodes);
    journals.push({ student_id: U[s.key], subject_id: SUBJ[code].id, title: `Reflections on ${SUBJ[code].chapters[0].title}`, body: `Today I finished the first chapter of ${SUBJ[code].name}. The idea of ${SUBJ[code].def.terms[0]} connects well with what I see at work. Questions to ask in the live class: how does this apply to small businesses?`, shared_with_faculty: chance(0.7), created_at: daysAgo(int(1, 25)) });
  }
  await insertMany(db, 'journals', ['student_id', 'subject_id', 'title', 'body', 'shared_with_faculty', 'created_at'], journals);
  count('journals', journals.length);
  log(`engagement: progress ${progress.length}, quiz attempts ${attempts.length}, submissions ${subs.length}, feedback ${feedback.length}, badges ${badges.length}, journals ${journals.length}`);
}

// =====================================================================
// 9. Fees
// =====================================================================
async function seedFees() {
  const invoices = [], payments = [];
  const push = (s, code, instNo, opts) => {
    const inst = PROG[code].fee_structure.instalments[instNo - 1];
    const year = opts.due.getFullYear();
    const invRow = { student_id: U[s.key], application_id: ENR[s.key].application_id ?? null, enrolment_id: ENR[s.key].id, invoice_no: invoiceNo(year), description: `${code} ${inst.label}`, line_items: j([{ head: inst.label, amount: inst.amount, fee_head_instalment: instNo }]), amount: inst.amount, due_at: opts.due, status: opts.status, paid_at: opts.paid ?? null, created_at: addDays(opts.due, -inst.due_days), _pay: opts.paid ? { s, amount: inst.amount, at: opts.paid, year } : null };
    invoices.push(invRow);
  };
  for (const s of JUL_MBA.concat(JUL_MCA)) {
    const code = s.plan.program;
    push(s, code, 1, { due: ist('2026-07-05'), status: 'paid', paid: between(ist('2026-06-25'), ist('2026-07-05')) });
    const overdue = [8, 15, 23].includes(s.n);
    push(s, code, 2, overdue ? { due: ist('2026-09-15'), status: 'overdue' } : { due: ist('2026-10-20'), status: 'due' });
  }
  for (const s of JAN_MBA) {
    push(s, 'MBA', 1, { due: ist('2026-01-10'), status: 'paid', paid: between(ist('2025-12-28'), ist('2026-01-09')) });
    push(s, 'MBA', 2, { due: ist('2026-07-05'), status: 'paid', paid: between(ist('2026-06-20'), ist('2026-07-04')) });
  }
  for (const s of GRADS) for (let i = 1; i <= 6; i++) {
    const w = semesterWindow('2023-01-15', i);
    const due = ist(ymd(addDays(new Date(w.start), -10)));
    push(s, 'BBA', i, { due, status: 'paid', paid: addDays(due, -int(1, 6)) });
  }
  const ires = await insertMany(db, 'invoices', ['student_id', 'application_id', 'enrolment_id', 'invoice_no', 'description', 'line_items', 'amount', 'due_at', 'status', 'paid_at', 'created_at'], invoices, { returning: ['id'] });
  ires.forEach((r, i) => {
    const p = invoices[i]._pay;
    if (p) payments.push({ invoice_id: r.id, student_id: U[p.s.key], gateway: 'razorpay', order_id: `order_${hex(7)}`, payment_id: `pay_${hex(7)}`, amount: p.amount, status: 'captured', receipt_no: receiptNo(p.year), receipt_pdf_ref: `receipts/${U[p.s.key]}/${invoices[i].invoice_no.replace(/\//g, '-')}.pdf`, raw: j({ method: pick(['upi', 'card', 'netbanking']), mock: true }), created_at: p.at });
  });
  const pres = await insertMany(db, 'payments', ['invoice_id', 'student_id', 'gateway', 'order_id', 'payment_id', 'amount', 'status', 'receipt_no', 'receipt_pdf_ref', 'raw', 'created_at'], payments, { returning: ['id', 'student_id'] });
  // refunds: one requested, one processed (Jul-2026 MBA students 9 and 12)
  const refundOf = (n, status) => { const sid = U[`student${String(n).padStart(2, '0')}`]; const pay = pres.find((p) => p.student_id === sid); return { payment_id: pay.id, student_id: sid, amount: status === 'processed' ? 5000 : PROG.MBA.fee_structure.instalments[0].amount, reason: status === 'processed' ? 'Late-fee waiver approved by the OL cell' : 'Duplicate payment made twice by mistake', status, approver_id: status === 'processed' ? U.admin : null, gateway_refund_id: status === 'processed' ? `rfnd_${hex(7)}` : null, created_at: daysAgo(status === 'processed' ? 20 : 2) }; };
  await insertMany(db, 'refunds', ['payment_id', 'student_id', 'amount', 'reason', 'status', 'approver_id', 'gateway_refund_id', 'created_at'], [refundOf(9, 'requested'), refundOf(12, 'processed')]);
  count('invoices', ires.length); count('payments', pres.length); count('refunds', 2);
  log(`fees: invoices ${ires.length}, payments ${pres.length}, refunds 2`);
}

// =====================================================================
// 10. Completed exam cycle for MBA Jan-2026 semester 1 (+ results & promotion via SQL functions)
// =====================================================================
async function seedExamCycle() {
  const bs = BSEM['MBA:Jan-2026:1'];
  const admin = U.admin;
  const [sched] = await insertMany(db, 'exam_schedules', ['batch_semester_id', 'name', 'type', 'registration_open', 'registration_close', 'created_at'],
    [{ batch_semester_id: bs, name: 'Term-End Examination – June 2026 (MBA Semester 1)', type: 'term_end', registration_open: ist('2026-05-15', '09:00'), registration_close: ist('2026-06-10', '23:59'), created_at: ist('2026-05-10') }], { returning: ['id'] });
  const codes = MBA_SUBJECTS.map((s) => s.code);
  // papers
  const papers = codes.map((code) => ({ subject_id: SUBJ[code].id, title: `${code} ${SUBJ[code].name} – Term-End Paper (Set 1)`, generation_rules: j({ mcq: 6, true_false: 3, match: 2, short: 2, long: 2, total: 70 }), question_ids: QB[code].map((q) => q.id), set_no: 1, total_marks: 70, created_by: SUBJ[code].faculty_id, locked: true, created_at: ist('2026-06-01') }));
  const pres = await insertMany(db, 'papers', ['subject_id', 'title', 'generation_rules', 'question_ids', 'set_no', 'total_marks', 'created_by', 'locked', 'created_at'], papers, { returning: ['id'] });
  // exams: one per day from 22 June
  const exams = codes.map((code, i) => ({ exam_schedule_id: sched.id, subject_id: SUBJ[code].id, starts_at: ist(ymd(addDays(ist('2026-06-22'), i)), '10:00'), ends_at: ist(ymd(addDays(ist('2026-06-22'), i)), '12:00'), duration_minutes: 120, paper_id: pres[i].id, paper_ids: [pres[i].id], max_marks: 70, pass_marks: 28, created_at: ist('2026-05-10'), _code: code }));
  const eres = await insertMany(db, 'exams', ['exam_schedule_id', 'subject_id', 'starts_at', 'ends_at', 'duration_minutes', 'paper_id', 'paper_ids', 'max_marks', 'pass_marks', 'created_at', 'enabled'], exams.map((e) => ({ ...e, enabled: true })), { returning: ['id'] });
  // registrations
  const regs = [];
  JAN_MBA.forEach((s, si) => eres.forEach((e) => regs.push({ exam_id: e.id, student_id: U[s.key], hall_ticket_no: `HT/2026/MBA/${String(si + 1).padStart(4, '0')}`, hall_ticket_pdf_ref: `certificates/${U[s.key]}/hall-ticket-2026-06.pdf`, created_at: ist('2026-06-01', '11:00') })));
  await insertMany(db, 'exam_registrations', ['exam_id', 'student_id', 'hall_ticket_no', 'hall_ticket_pdf_ref', 'created_at'], regs);
  let script = '';
  for (const s of JAN_MBA) script += `select public.transition_enrolment(${lit(ENR[s.key].id)}, 'EXAM_REGISTERED', 'Registered for term-end examination June 2026', ${lit(admin)});\n`;
  await db.query(script);
  await backdateTransitions('enrolment', JAN_MBA.map((s) => ENR[s.key].id), { EXAM_REGISTERED: ist('2026-06-01', '11:00') });
  // attempts
  const attempts = [];
  const FLAGS = [['tab_switch', 'low', 'Switched to another tab for 4s'], ['face_not_visible', 'medium', 'Face left the frame'], ['multiple_faces', 'high', 'Second person detected'], ['audio_detected', 'low', 'Background voices'], ['phone_detected', 'high', 'Mobile phone visible']];
  JAN_MBA.forEach((s, si) => {
    const weakSubjects = s.plan.backlog ? [0, 2, 4] : [];
    eres.forEach((e, ei) => {
      const p = weakSubjects.includes(ei) ? 0.12 : s.plan.backlog ? 0.55 : 0.6 + ((s.n * 7 + ei * 3) % 10) / 30;
      const answers = {}; const subj = {};
      for (const q of QB[exams[ei]._code]) {
        const [a, ok] = answerFor(q, p, rnd);
        answers[q.id] = a;
        if (q.type === 'short' || q.type === 'long') subj[q.id] = ok ? q.marks - int(0, 2) : int(0, Math.round(q.marks * 0.4));
      }
      const started = new Date(exams[ei].starts_at.getTime() + int(1, 6) * MIN);
      const nflags = int(1, 3);
      const flags = Array.from({ length: nflags }, (_, k) => { const f = FLAGS[(si + ei + k) % FLAGS.length]; return { t: int(300, 6600), type: f[0], severity: f[1], note: f[2] }; });
      attempts.push({ exam_id: e.id, student_id: U[s.key], paper_id: pres[ei].id, started_at: started, submitted_at: new Date(started.getTime() + int(95, 115) * MIN), last_saved_at: new Date(started.getTime() + 114 * MIN), answers: j(answers), scratchpad_data: j({ pages: 1, ref: `exam-media/${U[s.key]}/${e.id}/scratchpad-1.png` }),
        device_info: j({ browser: pick(['Chrome 126', 'Edge 125', 'Firefox 127']), os: pick(['Windows 11', 'Windows 10', 'macOS 14', 'Android 14']), screen: pick(['1920x1080', '1366x768', '1536x864']), webcam: true, mic: true }), ip: pick(IPS), flags: j(flags),
        identity_check: j({ photo_ref: `exam-media/${U[s.key]}/${e.id}/identity.jpg`, id_ref: `exam-media/${U[s.key]}/${e.id}/id-card.jpg`, face_match_score: 0.88 + Math.round(rnd() * 10) / 100, aadhaar_verified: true }), status: 'submitted', created_at: started, _subj: subj, _flags: flags, _examAt: exams[ei].starts_at, _ei: ei });
    });
  });
  const ares = await insertMany(db, 'exam_attempts', ['exam_id', 'student_id', 'paper_id', 'started_at', 'submitted_at', 'last_saved_at', 'answers', 'scratchpad_data', 'device_info', 'ip', 'flags', 'identity_check', 'status', 'created_at'], attempts, { returning: ['id'] });
  // auto-grade objective questions through the real SQL function
  await db.query(ares.map((a) => `select public.auto_grade_exam_attempt(${lit(a.id)});`).join('\n'));
  const scored = await rows(db, `select id, auto_score from public.exam_attempts where id = any($1)`, [ares.map((a) => a.id)]);
  const autoOf = Object.fromEntries(scored.map((r) => [r.id, Number(r.auto_score)]));
  // proctoring sessions (retention = exam date + 5 years)
  const procs = ares.map((a, i) => ({ exam_attempt_id: a.id, vendor: 'mock', session_ref: `mockproctor-${hex(6)}`, video_ref: `exam-media/proctoring/${a.id}.webm`, flags: j(attempts[i]._flags), retention_until: ymd(new Date(attempts[i]._examAt.getTime() + 5 * 365.25 * DAY)), legal_hold: false, proctor_notes: j(attempts[i]._flags.some((f) => f.severity === 'high') ? [{ by: U.p1, at: attempts[i]._examAt.toISOString(), note: 'Reviewed high-severity flag; no malpractice established.' }] : []), created_at: attempts[i].started_at }));
  const prs = await insertMany(db, 'proctoring_sessions', ['exam_attempt_id', 'vendor', 'session_ref', 'video_ref', 'flags', 'retention_until', 'legal_hold', 'proctor_notes', 'created_at'], procs, { returning: ['id', 'exam_attempt_id'] });
  await db.query(`update public.exam_attempts a set proctoring_session_id = m.pid from (select unnest($1::uuid[]) aid, unnest($2::uuid[]) pid) m where a.id = m.aid`, [prs.map((p) => p.exam_attempt_id), prs.map((p) => p.id)]);
  // evaluations (moderated)
  const evals = ares.map((a, i) => { const subjTotal = Object.values(attempts[i]._subj).reduce((x, y) => x + y, 0); const total = autoOf[a.id] + subjTotal; return { exam_attempt_id: a.id, evaluator_id: i % 2 ? U.e1 : U.e2, marks: j(attempts[i]._subj), total, moderated_by: SUBJ[codes[attempts[i]._ei]].faculty_id, moderated_total: Math.min(70, total + (chance(0.3) ? 1 : 0)), status: 'moderated', created_at: ist('2026-07-01') }; });
  await insertMany(db, 'evaluations', ['exam_attempt_id', 'evaluator_id', 'marks', 'total', 'moderated_by', 'moderated_total', 'status', 'created_at'], evals);
  // the real result pipeline
  const r1 = await one(db, `select public.process_results($1, true, $2) as n`, [bs, admin]);
  const r2 = await one(db, `select public.run_promotion($1, $2) as n`, [bs, admin]);
  // backdate the cycle
  const enrIds = JAN_MBA.map((s) => ENR[s.key].id);
  await db.query(`update public.batch_semesters set results_published_at = $2 where id = $1`, [bs, ist('2026-07-12', '10:00')]);
  await db.query(`update public.semester_results set published_at = $2 where batch_semester_id = $1`, [bs, ist('2026-07-12', '10:00')]);
  await db.query(`update public.results set created_at = $2, updated_at = $2 where batch_semester_id = $1`, [bs, ist('2026-07-12', '10:00')]);
  await backdateTransitions('enrolment', enrIds, { RESULT_DECLARED: ist('2026-07-12', '10:00'), PROMOTED: ist('2026-07-13', '10:00'), BACKLOG: ist('2026-07-13', '10:00') });
  await backdateTransitions('enrolment', enrIds, { ACTIVE: ist('2026-07-15', '09:00') }, `and reason like 'Semester 2%'`);
  const outcome = await rows(db, `select e.enrolment_id, e.status, e.current_semester, sr.sgpa, sr.backlogs from public.enrolments e join public.semester_results sr on sr.enrolment_id = e.id where e.id = any($1) order by e.enrolment_id`, [enrIds]);
  count('exam_schedules', 1); count('papers', pres.length); count('exams', eres.length); count('exam_registrations', regs.length); count('exam_attempts', ares.length); count('proctoring_sessions', prs.length); count('evaluations', evals.length);
  count('results', (await one(db, `select count(*)::int n from public.results where batch_semester_id = $1`, [bs])).n); count('semester_results', outcome.length);
  log(`exam cycle: ${ares.length} attempts, process_results=${r1.n}, run_promotion=${r2.n} -> ${outcome.map((o) => `${o.enrolment_id.split('/').pop()}:${o.status}(sgpa ${o.sgpa}, backlogs ${o.backlogs})`).join(', ')}`);
  // results notifications
  await insertMany(db, 'notifications', ['user_id', 'type', 'title', 'body', 'link', 'payload', 'read_at', 'delivered_channels', 'created_at'],
    JAN_MBA.map((s) => ({ user_id: U[s.key], type: 'result_published', title: 'Results published – Semester 1', body: `Your semester 1 results are published. SGPA ${outcome.find((o) => o.enrolment_id === ENR[s.key].enrolment_id)?.sgpa ?? ''}.`, link: '/student/results', payload: j({ semester: 1 }), read_at: chance(0.6) ? ist('2026-07-13') : null, delivered_channels: ['dashboard', 'email', 'sms'], created_at: ist('2026-07-12', '10:05') })));
  count('notifications', JAN_MBA.length);
}

// =====================================================================
// 11. Graduated cohort: results, semester results, certificates
// =====================================================================
async function seedGraduates() {
  const resRows = [], semRows = [], certs = [];
  const subjects = BBA_SUBJECTS.map((s) => SUBJ[s.code]);
  for (const s of GRADS) {
    const e = ENR[s.key];
    const base = s.plan.status === 'GRADUATED' ? 78 : 70;
    const grade = (t) => (t >= 90 ? ['O', 10] : t >= 80 ? ['A+', 9] : t >= 70 ? ['A', 8] : t >= 60 ? ['B+', 7] : t >= 50 ? ['B', 6] : ['C', 5]);
    for (const sub of subjects) {
      const total = base + int(-9, 12);
      const [g, gp] = grade(total);
      resRows.push({ enrolment_id: e.id, batch_semester_id: BSEM['BBA:Jan-2023:1'], subject_id: sub.id, internal_marks: Math.round(total * 0.3), external_marks: total - Math.round(total * 0.3), total, grade: g, grade_points: gp, status: 'pass', published: true, created_at: ist('2023-07-14') });
    }
    for (let sem = 1; sem <= 6; sem++) {
      const w = semesterWindow('2023-01-15', sem);
      semRows.push({ enrolment_id: e.id, batch_semester_id: BSEM[`BBA:Jan-2023:${sem}`], sgpa: (s.plan.status === 'GRADUATED' ? 8.1 : 7.6) + ((sem * 37) % 7) / 10 - 0.3, credits_earned: 20, backlogs: 0, outcome: 'promoted', marksheet_ref: `certificates/${U[s.key]}/marksheet-sem${sem}.pdf`, published_at: ist(ymd(addDays(new Date(w.exam_end), 10)), '10:00') });
    }
    for (const type of ['marksheet', 'provisional', 'degree']) {
      const issued = type === 'marksheet' ? ist('2026-01-20') : type === 'provisional' ? ist('2026-01-25') : ist('2026-02-20');
      const token = hex(16);
      certs.push({ enrolment_id: e.id, type, pdf_ref: `certificates/${U[s.key]}/${type}.pdf`, qr_token: token, sha256: sha256(`${e.enrolment_id}|${type}|${issued.toISOString()}|${s.name}`), issued_at: issued, issued_by: U.admin, verification_url: `${APP_URL}/verify/${token}`, valid: true, meta: j({ program: 'Bachelor of Business Administration (Online)', batch: 'Jan-2023', cgpa: s.plan.status === 'GRADUATED' ? 8.12 : 7.64, division: 'First', convocation: '2026-02-20' }) });
    }
  }
  await insertMany(db, 'results', ['enrolment_id', 'batch_semester_id', 'subject_id', 'internal_marks', 'external_marks', 'total', 'grade', 'grade_points', 'status', 'published', 'created_at'], resRows);
  await insertMany(db, 'semester_results', ['enrolment_id', 'batch_semester_id', 'sgpa', 'credits_earned', 'backlogs', 'outcome', 'marksheet_ref', 'published_at'], semRows);
  await insertMany(db, 'certificates', ['enrolment_id', 'type', 'pdf_ref', 'qr_token', 'sha256', 'issued_at', 'issued_by', 'verification_url', 'valid', 'meta'], certs);
  count('results', resRows.length); count('semester_results', semRows.length); count('certificates', certs.length);
  log(`graduates: results ${resRows.length}, semester_results ${semRows.length}, certificates ${certs.length}`);
}

// =====================================================================
// 12. Platform: announcements, notifications, groups, wikis, chat, tickets, feedback, reviews, help, compliance, api keys, mentor interactions
// =====================================================================
async function seedPlatform() {
  const admin = U.admin;
  // announcements
  const ann = [
    { title: 'Welcome to the July 2026 intake', body: 'Live classes run Monday to Saturday, 18:00–19:00 IST. Recordings are available within 24 hours. Download the app for class reminders.', scope: 'global', program_id: null, batch_id: null, channels: ['dashboard', 'email'], scheduled_at: ist('2026-07-14', '09:00'), sent_at: ist('2026-07-14', '09:00'), created_by: admin, created_at: ist('2026-07-13') },
    { title: 'Scheduled maintenance – Sunday 2 AM to 4 AM IST', body: 'The platform will be unavailable for about two hours this Sunday for a database upgrade. No classes are affected.', scope: 'global', program_id: null, batch_id: null, channels: ['dashboard', 'email', 'push'], scheduled_at: daysAgo(6), sent_at: daysAgo(6), created_by: admin, created_at: daysAgo(7) },
    { title: 'Durga Puja holidays 20–22 October', body: 'No live classes on 20, 21 and 22 October. Self-paced content and forums remain open. Assignment deadlines are unchanged.', scope: 'global', program_id: null, batch_id: null, channels: ['dashboard', 'sms'], scheduled_at: daysAgo(2), sent_at: daysAgo(2), created_by: admin, created_at: daysAgo(2) },
    { title: 'MBA: guest lecture on Indian start-up finance', body: 'Join us on Saturday for a guest session by a venture partner. Attendance counts towards internal marks.', scope: 'program', program_id: PROG.MBA.id, batch_id: null, channels: ['dashboard', 'email'], scheduled_at: daysAgo(4), sent_at: daysAgo(4), created_by: U.f3, created_at: daysAgo(4) },
    { title: 'MBA Jul-2026: Assignment 1 feedback released', body: 'Graded Assignment 1 submissions are now visible under Assessments with rubric scores and similarity reports.', scope: 'batch', program_id: PROG.MBA.id, batch_id: BATCH['MBA:Jul-2026'].id, channels: ['dashboard', 'push'], scheduled_at: daysAgo(1), sent_at: daysAgo(1), created_by: U.f1, created_at: daysAgo(1) },
    { title: 'Term-end exam registration opens 1 December', body: 'Registration for the December 2026 term-end examinations opens on 1 December. Clear fee dues before registering.', scope: 'global', program_id: null, batch_id: null, channels: ['dashboard', 'email', 'sms'], scheduled_at: daysFromNow(3), sent_at: null, created_by: admin, created_at: new Date() },
  ];
  await insertMany(db, 'announcements', ['title', 'body', 'scope', 'program_id', 'batch_id', 'channels', 'scheduled_at', 'sent_at', 'created_by', 'created_at'], ann);
  count('announcements', ann.length);
  // notifications
  const notes = [];
  const today = todayIST();
  for (const s of JUL_MBA.slice(0, 12)) {
    notes.push({ user_id: U[s.key], type: 'class_reminder', title: 'Live class in 1 hour – Principles of Management', body: `Principles of Management starts at 18:00 IST today (${today}). Join from your dashboard.`, link: '/student/classes', payload: j({ when: '1 hour' }), read_at: chance(0.5) ? daysAgo(0, 1) : null, delivered_channels: ['dashboard', 'push'], created_at: daysAgo(0, 2) });
    notes.push({ user_id: U[s.key], type: 'deadline_reminder', title: 'Due soon – Assignment 2', body: `MBA104 Assignment 2 is due on ${ymd(daysFromNow(25))}.`, link: '/student/assessments', payload: j({ due: ymd(daysFromNow(25)) }), read_at: null, delivered_channels: ['dashboard', 'email'], created_at: daysAgo(1) });
  }
  for (const s of ENROLLED.filter((x) => x.plan.kind !== 'graduate').slice(0, 8)) notes.push({ user_id: U[s.key], type: 'mentor_assigned', title: 'Your mentor has been assigned', body: 'Your mentor will contact you this week. You can message them from the dashboard.', link: '/student/mentor', payload: j({}), read_at: daysAgo(20), delivered_channels: ['dashboard', 'email'], created_at: daysAgo(30) });
  for (const n of [8, 15, 23]) notes.push({ user_id: U[`student${String(n).padStart(2, '0')}`], type: 'fee_due', title: 'Fee overdue – Semester 2 fee', body: 'Your semester 2 instalment of ₹40,000 was due on 15 September. Pay now to avoid exam registration being blocked.', link: '/student/fees', payload: j({ amount: 40000 }), read_at: null, delivered_channels: ['dashboard', 'email', 'sms'], created_at: daysAgo(3) });
  await insertMany(db, 'notifications', ['user_id', 'type', 'title', 'body', 'link', 'payload', 'read_at', 'delivered_channels', 'created_at'], notes);
  count('notifications', notes.length);

  // groups: tutorial ×2, mentor groups, project ×2, community (batch groups already created by enrol_from_application)
  const julBatch = BATCH['MBA:Jul-2026'].id;
  const groupDefs = [
    { name: 'MBA Jul-2026 Tutorial A', type: 'tutorial', batch_id: julBatch, subject_id: null, created_by: U.f1, members: JUL_MBA.slice(0, 13).map((s) => [U[s.key], 'member']).concat([[U.f1, 'owner']]) },
    { name: 'MBA Jul-2026 Tutorial B', type: 'tutorial', batch_id: julBatch, subject_id: null, created_by: U.f2, members: JUL_MBA.slice(13).map((s) => [U[s.key], 'member']).concat([[U.f2, 'owner']]) },
    { name: 'Project: Go-to-market plan for a D2C brand', type: 'project', batch_id: julBatch, subject_id: SUBJ.MBA104.id, created_by: U.f4, members: JUL_MBA.slice(0, 5).map((s) => [U[s.key], 'member']).concat([[U.f4, 'owner']]) },
    { name: 'Project: Cost structure of a cloud kitchen', type: 'project', batch_id: julBatch, subject_id: SUBJ.MBA102.id, created_by: U.f2, members: JUL_MBA.slice(5, 10).map((s) => [U[s.key], 'member']).concat([[U.f2, 'owner']]) },
    { name: 'Cross-program Learning Community', type: 'community', batch_id: null, subject_id: null, created_by: admin, members: ENROLLED.map((s) => [U[s.key], 'member']).concat(FACULTY_KEYS.map((k) => [U[k], 'moderator']), [[admin, 'owner']]) },
  ];
  const mentees = await rows(db, `select mentor_id, student_id from public.mentor_assignments where active`);
  for (const mk of MENTOR_KEYS) {
    const m = STAFF.find((s) => s.key === mk);
    groupDefs.push({ name: `${m.name} – Mentees`, type: 'mentor', batch_id: null, subject_id: null, created_by: U[mk], members: mentees.filter((x) => x.mentor_id === U[mk]).map((x) => [x.student_id, 'member']).concat([[U[mk], 'owner']]) });
  }
  const gres = await insertMany(db, 'groups', ['name', 'type', 'batch_id', 'subject_id', 'created_by'], groupDefs, { returning: ['id'] });
  const gm = [];
  gres.forEach((g, i) => { const seen = new Set(); for (const [uid, role] of groupDefs[i].members) { if (seen.has(uid)) continue; seen.add(uid); gm.push({ group_id: g.id, user_id: uid, role }); } });
  await insertMany(db, 'group_members', ['group_id', 'user_id', 'role'], gm, { onConflict: 'do nothing' });
  count('groups', gres.length); count('group_members', gm.length);
  // wikis for the two project groups (2 revisions each)
  for (const i of [2, 3]) {
    const g = gres[i];
    const v1 = `# ${groupDefs[i].name}\n\n## Scope\nInitial outline agreed on the first call. Sections: problem statement, market sizing, plan, financials.\n`;
    const v2 = v1 + `\n## Work split\n- Research: members 1–2\n- Financial model: member 3\n- Deck and presentation: members 4–5\n\n## Timeline\nDraft by ${ymd(daysFromNow(10))}, review with faculty on ${ymd(daysFromNow(14))}.\n`;
    const editor = groupDefs[i].members[0][0];
    const [w] = await insertMany(db, 'wikis', ['group_id', 'title', 'body', 'version', 'updated_by', 'created_at', 'updated_at'], [{ group_id: g.id, title: 'Project workspace', body: v2, version: 2, updated_by: editor, created_at: daysAgo(12), updated_at: daysAgo(3) }], { returning: ['id'] });
    await insertMany(db, 'wiki_revisions', ['wiki_id', 'version', 'body', 'edited_by', 'created_at'], [{ wiki_id: w.id, version: 1, body: v1, edited_by: editor, created_at: daysAgo(12) }, { wiki_id: w.id, version: 2, body: v2, edited_by: groupDefs[i].members[1][0], created_at: daysAgo(3) }]);
    count('wikis', 1); count('wiki_revisions', 2);
  }
  // chat: one group room, one content room
  const chat = [];
  const tutA = gres[0].id;
  const lines = ['Hi everyone, is the tutorial tomorrow at 7?', 'Yes, 19:00 IST right after the live class.', 'Can someone share the ratio analysis sheet?', 'Uploaded it to the wiki.', 'Thanks! The P&L example in chapter 5 was confusing.', 'Watch from the Example index point, it clears up.', 'Reminder: Assignment 2 due in 3 weeks.', 'Anyone forming a study group for Business Statistics?', 'Count me in.', 'Me too, let us meet Sunday 10 AM.'];
  lines.forEach((m, i) => chat.push({ room: `group:${tutA}`, sender_id: U[JUL_MBA[i % 13].key], body: m, created_at: daysAgo(3, 30 - i * 2) }));
  const video = SUBJ.MBA101.chapters[0].items.video;
  ['Is the Taylor vs Fayol comparison examinable?', 'Yes – see the question bank tags for chapter 2.', 'The audio drops at 14:20 on the primary stream, switched to backup.', 'Thanks for flagging, re-encoded the segment.', 'Great intro, the Tata example made it click.', 'Agreed!'].forEach((m, i) => chat.push({ room: `content:${video}`, sender_id: i === 1 || i === 3 ? U.f1 : U[JUL_MBA[i + 2].key], body: m, created_at: daysAgo(5, 20 - i) }));
  await insertMany(db, 'chat_messages', ['room', 'sender_id', 'body', 'created_at'], chat);
  count('chat_messages', chat.length);
  // support tickets
  const tickets = [
    { user_id: U.student07, category: 'technical', subject: 'Video keeps buffering on mobile data', body: 'The primary stream stalls every few minutes on Jio 4G. Backup works but the quality is lower.', status: 'resolved', assigned_to: admin, replies: j([{ by: admin, at: daysAgo(4).toISOString(), text: 'Please enable Low bandwidth mode from the sidebar; it defaults video to audio-only on slow links.' }, { by: U.student07, at: daysAgo(3).toISOString(), text: 'That worked, thank you.' }]), created_at: daysAgo(5) },
    { user_id: U.student15, category: 'fees', subject: 'Receipt not showing for semester 1 payment', body: 'I paid on 2 July but cannot download the receipt PDF.', status: 'in_progress', assigned_to: admin, replies: j([{ by: admin, at: daysAgo(1).toISOString(), text: 'We are regenerating the receipt from the gateway record; it will appear within 24 hours.' }]), created_at: daysAgo(2) },
    { user_id: U.student31, category: 'exam', subject: 'Re-evaluation request for MBA103', body: 'I believe my descriptive answers in Financial Accounting were under-marked. Please re-evaluate.', status: 'open', assigned_to: null, replies: j([]), created_at: daysAgo(1) },
  ];
  await insertMany(db, 'support_tickets', ['user_id', 'category', 'subject', 'body', 'status', 'assigned_to', 'replies', 'created_at'], tickets);
  count('support_tickets', tickets.length);
  // feedback forms (end of subject, Jan-2026 cohort)
  const ff = [];
  JAN_MBA.slice(0, 5).forEach((s, i) => ['MBA101', 'MBA10' + (2 + (i % 5))].forEach((code) => ff.push({ type: 'end_of_subject', subject_id: SUBJ[code].id, batch_semester_id: BSEM['MBA:Jan-2026:1'], student_id: U[s.key], ratings: j({ content_quality: int(3, 5), faculty_engagement: int(3, 5), platform_experience: int(3, 5), assessment_fairness: int(3, 5) }), comments: pick(['More case studies please.', 'Live classes were excellent.', 'Reading material could be shorter.', 'Quizzes helped me stay on track.', null]), created_at: ist('2026-07-08') })));
  await insertMany(db, 'feedback_forms', ['type', 'subject_id', 'batch_semester_id', 'student_id', 'ratings', 'comments', 'created_at'], ff);
  count('feedback_forms', ff.length);
  // course reviews
  const cr = MBA_SUBJECTS.map((s, i) => ({ subject_id: SUBJ[s.code].id, reviewer_id: U[FACULTY_KEYS[(i + 1) % 6]], checklist: j({ outcomes_mapped: true, content_updated_this_year: i % 2 === 0, assessment_aligned: true, accessibility_checked: i % 3 === 0, industry_input: false }), due_date: ymd(daysFromNow(30 + i * 7)), completed_at: i === 0 ? daysAgo(2) : null, outcome: i === 0 ? 'approved' : null, notes: i === 0 ? 'Minor updates to module 3 examples recommended.' : null }));
  await insertMany(db, 'course_reviews', ['subject_id', 'reviewer_id', 'checklist', 'due_date', 'completed_at', 'outcome', 'notes'], cr);
  count('course_reviews', cr.length);
  // mentor interactions
  const mi = [];
  for (const x of sample(mentees, 10)) mi.push({ mentor_id: x.mentor_id, student_id: x.student_id, channel: pick(['call', 'email', 'chat', 'meeting']), note: pick(['Checked in on progress; student is on track.', 'Discussed time management for working professionals.', 'Student struggling with Business Statistics; suggested tutorial group.', 'No response to two calls; escalating to OL cell.', 'Fee concern raised; referred to accounts.']), escalated: chance(0.2), occurred_at: daysAgo(int(1, 25)) });
  await insertMany(db, 'mentor_interactions', ['mentor_id', 'student_id', 'channel', 'note', 'escalated', 'occurred_at'], mi);
  count('mentor_interactions', mi.length);

  // public content: founder page draft from docs/content/founder.md (only when missing, so admin edits survive re-seeding)
  {
    const raw = readFileSync(join(ROOT, 'docs', 'content', 'founder.md'), 'utf8');
    const fm = /^---\n([\s\S]*?)\n---\n/.exec(raw.replace(/\r\n/g, '\n'));
    const meta = Object.fromEntries((fm?.[1] ?? '').split('\n').map((l) => l.split(/:\s(.+)/)).filter((p) => p[1]).map(([k, v]) => [k.trim(), v.trim()]));
    const body = raw.replace(/\r\n/g, '\n').slice(fm ? fm[0].length : 0).trim();
    const quoteRaw = /^>\s*(.+)$/m.exec(body)?.[1]?.replace(/^\*|\*$/g, '') ?? '';
    const quote = quoteRaw.startsWith('[') ? '' : quoteRaw; // bracketed text is a placeholder, not an approved quote
    const value = { title: meta.title ?? 'Our Founder', name: meta.name ?? 'Gurudev Sri Sri Ravi Shankar', image: meta.image ?? '/brand/founder-gurudev.webp', about_url: meta.about_url ?? 'https://srisriuniversity.edu.in/', body_md: body.replace(/^>.*$/m, '').trim(), quote, approved: false };
    await db.query(`insert into platform_settings(key, value) values ('content_founder', $1) on conflict (key) do nothing`, [JSON.stringify(value)]);
    await db.query(`insert into platform_settings(key, value) values ('tagline', '"Best of East and West"') on conflict (key) do nothing`);
  }

  // help articles (docs/USER_GUIDES/<slug>.md overrides body)
  const guideBody = (a) => {
    // 1) docs/USER_GUIDES/<slug>.md  2) a role guide (whole file or one "## section" of it)  3) built-in text
    const own = join(ROOT, 'docs', 'USER_GUIDES', `${a.slug}.md`);
    if (existsSync(own)) return readFileSync(own, 'utf8');
    if (!a.source) return a.body_md;
    const f = join(ROOT, 'docs', 'USER_GUIDES', a.source.file);
    if (!existsSync(f)) return a.body_md;
    const md = readFileSync(f, 'utf8');
    if (!a.source.section) return md;
    const lines = md.split(/\r?\n/);
    const start = lines.findIndex((l) => l.startsWith('## ') && l.slice(3).trim().toLowerCase() === a.source.section.toLowerCase());
    if (start < 0) return a.body_md;
    let end = lines.findIndex((l, k) => k > start && l.startsWith('## '));
    if (end < 0) end = lines.length;
    return `# ${a.title}\n\n${lines.slice(start + 1, end).join('\n').trim()}\n`;
  };
  for (const a of HELP_ARTICLES) {
    const body = guideBody(a);
    await db.query(`insert into public.help_articles (slug, audience, title, body_md, "order", updated_at) values ($1,$2,$3,$4,$5, now()) on conflict (slug) do update set audience = excluded.audience, title = excluded.title, body_md = excluded.body_md, "order" = excluded."order", updated_at = now()`, [a.slug, a.audience, a.title, body, a.order]);
  }
  count('help_articles', HELP_ARTICLES.length);
  // compliance documents from docs/policies/*.md
  const SECTION = [['privacy', 'E'], ['retention', 'E'], ['server-location', 'E/G'], ['backup', 'G'], ['uptime', 'G'], ['load', 'G/R'], ['scalab', 'R'], ['cost', 'R'], ['faculty-training', 'U'], ['mooc', 'U'], ['content', 'U'], ['ol-cell', 'V'], ['support', 'V'], ['governance', 'V'], ['quality', 'W'], ['review', 'W'], ['improvement', 'W'], ['collaboration', 'L'], ['consent', 'E'], ['sops', 'V']];
  const polDir = join(ROOT, 'docs', 'policies');
  const files = existsSync(polDir) ? readdirSync(polDir).filter((f) => f.endsWith('.md')) : [];
  const docs = files.length ? files.map((f) => {
    const body = readFileSync(join(polDir, f), 'utf8');
    const slug = f.replace(/\.md$/, '');
    const title = (body.match(/^#\s+(.+)$/m)?.[1] ?? slug).replace(/\s+—.*$/, '').trim();
    // prefer the section(s) the document itself declares ("UGC checklist section E" / "sections G and R"), else the slug map
    const declared = body.match(/checklist sections?\s+([A-Z](?:(?:,\s*|\s+and\s+)[A-Z])*)/i)?.[1];
    const section = declared ? declared.split(/,\s*|\s+and\s+/).map((x) => x.toUpperCase()).join('/') : (SECTION.find(([k]) => slug.includes(k))?.[1] ?? 'E');
    const version = body.match(/\|\s*(?:Consent\s+)?version\s*\|\s*[^|0-9]*(\d+(?:\.\d+)*)/i)?.[1] ?? '1.0';
    const approved = body.match(/\|\s*Approved by\s*\|\s*([^|]+)\|/i)?.[1]?.trim() ?? 'Registrar, Sri Sri University';
    const eff = body.match(/\|\s*Effective date\s*\|\s*([^|]+)\|/i)?.[1]?.trim();
    const effective = eff && !Number.isNaN(Date.parse(eff)) ? ymd(new Date(Date.parse(eff) + 12 * HOUR)) : '2026-10-01';
    return { slug, title, section, body, version, approved, effective };
  }) : [['privacy-policy', 'Privacy Policy', 'E'], ['data-retention-policy', 'Data Retention Policy', 'E'], ['server-location-statement', 'Server Location Statement', 'E/G'], ['backup-and-disaster-recovery-plan', 'Backup and Disaster Recovery Plan', 'G'], ['uptime-sla', 'Uptime SLA', 'G']].map(([slug, title, section]) => ({ slug, title, section, body: `# ${title}\n\nPlaceholder — the policy text will be added by the OL cell.`, version: '0.1', approved: 'Registrar, Sri Sri University', effective: '2026-10-01' }));
  for (const d of docs) {
    await db.query(`insert into public.compliance_documents (checklist_section, title, slug, body_md, version, approved_by, effective_from) values ($1,$2,$3,$4,$5,$6,$7)
      on conflict (slug) do update set checklist_section = excluded.checklist_section, title = excluded.title, body_md = excluded.body_md, version = excluded.version, approved_by = excluded.approved_by, effective_from = excluded.effective_from, updated_at = now()`, [d.section, d.title, d.slug, d.body, d.version, d.approved, d.effective]);
  }
  count('compliance_documents', docs.length);
  // API key
  apiKeyPlain = `ssu_live_${hex(16)}`;
  await db.query(`insert into public.api_keys (name, key_hash, prefix, scopes, active) values ('ERP integration', $1, $2, $3, true)`, [sha256(apiKeyPlain), apiKeyPlain.slice(0, 12), ['erp:read', 'erp:write']]);
  count('api_keys', 1);
  log(`platform: announcements ${ann.length}, notifications ${notes.length}, groups ${gres.length}, chat ${chat.length}, tickets ${tickets.length}, feedback ${ff.length}, reviews ${cr.length}, help ${HELP_ARTICLES.length}, compliance ${docs.length}`);
}

// =====================================================================
// 13. Activity logs (~500 rows over the last 30 days)
// =====================================================================
async function seedActivityLogs() {
  const actions = [['login', 'session', 30], ['content.view', 'content_item', 30], ['quiz.submit', 'quiz', 12], ['assignment.submit', 'assignment', 6], ['exam.start', 'exam', 2], ['download', 'content_item', 10], ['forum.post', 'forum_thread', 5], ['class.join', 'session', 5]];
  const weighted = actions.flatMap(([a, e, w]) => Array(w).fill([a, e]));
  const videoIds = MBA_SUBJECTS.flatMap((s) => SUBJ[s.code].chapters.map((c) => c.items.video));
  const logsOut = [];
  const pool = [...JUL_MBA, ...JAN_MBA, ...JUL_MCA];
  for (let i = 0; i < 480; i++) {
    const s = pick(pool);
    const [action, entity] = pick(weighted);
    const maxDaysBack = s.staleLogin ? 30 : 30;
    const minDaysBack = s.staleLogin ? 16 : 0;
    const at = daysAgo(int(minDaysBack, maxDaysBack), int(0, 23));
    logsOut.push({ user_id: U[s.key], role: 'student', action, entity_type: entity, entity_id: entity === 'content_item' ? pick(videoIds) : entity === 'quiz' ? pick(Object.values(QUIZ)).id : null, ip: pick(IPS), user_agent: pick(UAS), device_fingerprint: sha256(s.email + (i % 3)).slice(0, 16), meta: j(action === 'content.view' ? { seconds: int(60, 1800) } : action === 'login' ? { method: 'password' } : {}), created_at: at });
  }
  for (let i = 0; i < 30; i++) {
    const st = pick(STAFF);
    logsOut.push({ user_id: U[st.key], role: st.roles.join(','), action: pick(['login', 'content.upload', 'assignment.grade', 'announcement.send', 'application.verify', 'session.start']), entity_type: null, entity_id: null, ip: pick(IPS), user_agent: UAS[0], device_fingerprint: sha256(st.email).slice(0, 16), meta: j({}), created_at: daysAgo(int(0, 29), int(0, 23)) });
  }
  await insertMany(db, 'activity_logs', ['user_id', 'role', 'action', 'entity_type', 'entity_id', 'ip', 'user_agent', 'device_fingerprint', 'meta', 'created_at'], logsOut);
  count('activity_logs', logsOut.length);
  log(`activity logs ${logsOut.length}`);
}

// =====================================================================
// Summary
// =====================================================================
async function printSummary() {
  const tables = await rows(db, `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> '_migrations' order by 1`);
  const cres = await rows(db, tables.map((t) => `select '${t.table_name}' as t, (select count(*)::int from public."${t.table_name}") as n`).join(' union all '));
  const counts = cres.map((r) => [r.t, r.n]);
  const empty = counts.filter(([, n]) => n === 0).map(([t]) => t);
  console.log('\n================ SEED SUMMARY (row counts after seeding) ================');
  const colW = 24;
  for (let i = 0; i < counts.length; i += 3) console.log(counts.slice(i, i + 3).map(([t, n]) => `${t.padEnd(colW)}${String(n).padStart(6)}`).join('   '));
  if (empty.length) console.log(`\nTables intentionally left empty: ${empty.join(', ')}`);
  const mentors = await rows(db, `select p.full_name, count(ma.id)::int n from public.profiles p left join public.mentor_assignments ma on ma.mentor_id = p.id and ma.active where 'mentor' = any(p.roles) group by p.id order by 1`);
  console.log(`\nMentor loads: ${mentors.map((m) => `${m.full_name} ${m.n}`).join(' | ')}`);
  const cert = await one(db, `select c.qr_token, c.verification_url from public.certificates c where c.type = 'degree' order by c.issued_at limit 1`);
  console.log(`Verify a degree certificate: ${cert?.verification_url}`);
  console.log('\n================ DEMO LOGINS (password for everyone: ' + PASSWORD + ') ================');
  const pad = (s, n) => String(s).padEnd(n);
  console.log(pad('Role', 22) + pad('Email', 44) + 'Name');
  for (const s of STAFF) console.log(pad(s.roles.join('+'), 22) + pad(s.email, 44) + s.name);
  const show = [[1, 'applicant (APPLICANT)'], [2, 'applicant (VERIFIED)'], [3, 'applicant (SHORTLISTED)'], [4, 'applicant (FEE_PAID)'], [5, 'student MBA Jul-2026'], [7, 'student MBA (fast learner)'], [10, 'student MBA (slow learner)'], [8, 'student MBA (fee overdue)'], [11, 'student MBA (no login >14d)'], [30, 'student MBA Jan-2026 sem 2'], [35, 'student MBA (BACKLOG)'], [36, 'student MCA Jul-2026'], [39, 'student BBA (GRADUATED)'], [40, 'student BBA (ALUMNI)']];
  for (const [n, label] of show) { const s = STUDENTS[n - 1]; console.log(pad(label, 30) + pad(s.email, 36) + s.name); }
  console.log(`...and student05–student40@srisriuniversity.edu.in (40 students in total).`);
  console.log(`\nERP integration API key (shown once, store it now): ${apiKeyPlain}`);
  console.log(`Scopes: erp:read, erp:write — send as "Authorization: Bearer <key>" to /api/v1/*`);
}

// =====================================================================
async function main() {
  reseed(20260715);
  await db.connect();
  await refuseOnRealContent(db);
  const steps = [
    ['auth users', ensureAuthUsers], ['clean previous demo data', cleanDemoData], ['profiles', seedProfiles], ['programs & batches', seedPrograms],
    ['curriculum', seedCurriculum], ['admissions & enrolments', seedAdmissions], ['timetable & sessions', seedTimetable], ['engagement', seedEngagement],
    ['fees', seedFees], ['exam cycle & results', seedExamCycle], ['graduates & certificates', seedGraduates], ['platform data', seedPlatform], ['activity logs', seedActivityLogs], ['summary', printSummary],
  ];
  for (const [name, fn] of steps) { step = name; await fn(); }
  log('seed complete');
}

main().catch(async (e) => {
  console.error(`\nSEED FAILED at step "${step}": ${e.message}`);
  if (e.detail) console.error('detail:', e.detail);
  if (e.where) console.error('where:', e.where);
  if (e.position && e.query) console.error('position:', e.position);
  console.error(e.stack?.split('\n').slice(1, 4).join('\n'));
  process.exitCode = 1;
}).finally(() => db.end());
