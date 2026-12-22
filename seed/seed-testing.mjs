#!/usr/bin/env node
// SSU ODL LMS: end-to-end TESTING data (run after the base seed). `node seed/seed-testing.mjs` or `pnpm db:seed:testing`.
//
// Creates (and on every run resets) a 2-semester programme, PGDBA, so one tester can walk the whole journey:
//   Semester 1 learner (arjun.sem1) → proctored exam → results → promotion → Semester 2 opens
//   Semester 2 learner (kavya.sem2) → proctored exam → results → DEGREE_ELIGIBLE → degree issued → approved → download + email
// plus MBA semester-2 courses for the base seed's promoted MBA Jan-2026 cohort. Exams are open "now" for 30 days.
import { refuseOnRealContent } from './lib/guard.mjs';
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { makeClient, insertMany, one, rows, j } from './lib/db.mjs';
import { VIDEO_PRIMARY, VIDEO_BACKUPS, SAMPLE_PDF, semesterWindow } from './data/curriculum.mjs';
import { PASSWORD, DOMAIN, PGDBA, PGDBA_SUBJECTS, PGDBA_LEARNERS, MBA_SEM2 } from './data/testing.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error('DATABASE_URL, SUPABASE_URL and SUPABASE_SECRET_KEY must be set in the root .env');
  process.exit(1);
}
const db = makeClient(DATABASE_URL);
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
const t0 = Date.now();
const log = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
const DAY = 86_400_000;
const LETTERS = ['a', 'b', 'c', 'd'];
const ist = (date, time = '00:00') => new Date(`${date}T${time}:00+05:30`);
const istDay = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Rotate options so the correct one (listed first in the data) lands at position (index % 4). */
function mcq(q, index) {
  const [text, correct, ...wrong] = q;
  const pos = index % 4;
  const opts = [...wrong];
  opts.splice(pos, 0, correct);
  return { body: { text, options: opts.map((t, k) => ({ id: LETTERS[k], text: t })) }, answer: { correct: [LETTERS[pos]] }, key: LETTERS[pos], correctText: correct };
}

// ------------------------------------------------------------------ users
async function ensureUser(email, name) {
  const { data: found } = await supabase.from('profiles').select('id').eq('email', email).maybeSingle();
  if (found) {
    await supabase.auth.admin.updateUserById(found.id, { password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
    return found.id;
  }
  const { data, error } = await supabase.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(`createUser ${email}: ${error.message}`);
  await db.query(`insert into public.profiles (id, email, full_name) values ($1, $2, $3) on conflict (id) do nothing`, [data.user.id, email, name]);
  return data.user.id;
}
async function staffId(local) {
  const r = await one(db, `select id from public.profiles where email = $1`, [`${local}@${DOMAIN}`]);
  if (!r) throw new Error(`Staff ${local}@${DOMAIN} not found — run the base seed first (pnpm db:seed).`);
  return r.id;
}

// ------------------------------------------------------------------ reset previous testing data
async function resetProgram(code, studentIds) {
  const p = await one(db, `select id from public.programs where code = $1`, [code]);
  await db.query(`delete from public.notifications where user_id = any($1)`, [studentIds]);
  await db.query(`delete from public.content_progress where student_id = any($1)`, [studentIds]);
  await db.query(`delete from public.quiz_attempts where student_id = any($1)`, [studentIds]);
  await db.query(`delete from public.attendance where student_id = any($1)`, [studentIds]);
  await db.query(`delete from public.exam_attempts where student_id = any($1)`, [studentIds]);
  await db.query(`delete from public.exam_registrations where student_id = any($1)`, [studentIds]);
  await db.query(`delete from public.mentor_assignments where student_id = any($1)`, [studentIds]);
  if (!p) return;
  await db.query(`update public.certificates set replaced_by = null where enrolment_id in (select id from public.enrolments where program_id = $1)`, [p.id]);
  await db.query(`delete from public.certificates where enrolment_id in (select id from public.enrolments where program_id = $1)`, [p.id]);
  await db.query(`delete from public.invoices where enrolment_id in (select id from public.enrolments where program_id = $1)`, [p.id]);
  await db.query(`delete from public.exam_attempts where exam_id in (select x.id from public.exams x join public.subjects s on s.id = x.subject_id where s.program_id = $1)`, [p.id]);
  await db.query(`delete from public.exams where subject_id in (select id from public.subjects where program_id = $1)`, [p.id]);
  await db.query(`delete from public.status_transitions where entity_type = 'enrolment' and entity_id in (select id from public.enrolments where program_id = $1)`, [p.id]);
  await db.query(`delete from public.enrolments where program_id = $1`, [p.id]);
  await db.query(`delete from public.applications where program_id = $1`, [p.id]);
  await db.query(`delete from public.groups where batch_id in (select id from public.batches where program_id = $1) or subject_id in (select id from public.subjects where program_id = $1)`, [p.id]);
  await db.query(`delete from public.feedback_forms where subject_id in (select id from public.subjects where program_id = $1)`, [p.id]);
  await db.query(`delete from public.programs where id = $1`, [p.id]);
}

// ------------------------------------------------------------------ main
async function main() {
  await db.connect();
  await refuseOnRealContent(db);
  const F = { anjali: await staffId('faculty.anjali'), priya: await staffId('faculty.priya'), rajesh: await staffId('faculty.rajesh'), kavita: await staffId('faculty.kavita'), sandeep: await staffId('faculty.sandeep') };
  const admin = await staffId('admin.olcell');
  const mentor = await staffId('mentor.suresh');

  // Learners (accounts as the admissions portal would create them: login ID = email, password set there).
  const L = {};
  for (const [i, s] of PGDBA_LEARNERS.entries()) {
    L[s.local] = { ...s, id: await ensureUser(`${s.local}@${DOMAIN}`, s.name), i };
  }
  const studentIds = Object.values(L).map((s) => s.id);
  log(`learner accounts ready (${studentIds.length})`);

  await resetProgram(PGDBA.code, studentIds);
  log('previous testing data reset');

  // Profiles: learner role, Aadhaar verified and ABC / APAAR ID (both captured by the admissions portal).
  for (const s of Object.values(L)) {
    const lastLogin = s.stale ? new Date(Date.now() - 21 * DAY) : new Date(Date.now() - (s.i % 3) * DAY);
    await db.query(`update public.profiles set full_name = $2, roles = '{student}', is_active = true, gender = $3, category = $4, mobile = $5, dob = $6,
      aadhaar_verified = true, abc_id = $7, last_login_at = $8 where id = $1`,
      [s.id, s.name, s.gender, ['GEN', 'OBC', 'GEN', 'SC', 'GEN'][s.i % 5], `9437${String(100000 + s.i * 7919).slice(-6)}`, `${1996 + (s.i % 6)}-0${1 + (s.i % 9)}-1${s.i % 9}`, `5512${String(10000000 + s.i * 1234567).slice(-8)}`, lastLogin]);
  }

  // Programme, semesters, batches, batch-semesters.
  const per = PGDBA.fee_total / 2;
  const fee = { currency: 'INR', total: PGDBA.fee_total, instalments: [1, 2].map((n) => ({ no: n, label: `Semester ${n} fee`, amount: per, due_days: 15 })) };
  const prog = await one(db, `insert into public.programs (code, name, level, duration_semesters, total_credits, fee_structure, eligibility_criteria, promotion_rules, degree_rules, description, pass_percent, active)
    values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10,40,true) returning id`,
    [PGDBA.code, PGDBA.name, PGDBA.level, PGDBA.duration_semesters, PGDBA.total_credits, j(fee), j(PGDBA.eligibility_criteria), j(PGDBA.promotion_rules), j(PGDBA.degree_rules), PGDBA.description]);
  const sems = await insertMany(db, 'semesters', ['program_id', 'number', 'credits_required'], [1, 2].map((n) => ({ program_id: prog.id, number: n, credits_required: PGDBA.per_sem_credits })), { returning: ['id', 'number'] });
  const SEM = Object.fromEntries(sems.map((s) => [s.number, s.id]));
  await insertMany(db, 'fee_heads', ['program_id', 'name', 'amount', 'semester', 'instalment_no', 'due_days'], fee.instalments.map((i) => ({ program_id: prog.id, name: `PGDBA ${i.label}`, amount: i.amount, semester: i.no, instalment_no: i.no, due_days: 15 })));
  const [jan, jul] = await insertMany(db, 'batches', ['program_id', 'intake_label', 'start_date', 'end_date', 'status'], [
    { program_id: prog.id, intake_label: 'Jan-2026', start_date: '2026-01-15', end_date: '2026-12-31', status: 'running' },
    { program_id: prog.id, intake_label: 'Jul-2026', start_date: '2026-07-15', end_date: '2027-06-30', status: 'running' },
  ], { returning: ['id', 'intake_label'] });
  const w = (start, n) => semesterWindow(start, n);
  const [bsJan1, bsJan2, bsJul1] = await insertMany(db, 'batch_semesters', ['batch_id', 'semester_id', 'start_date', 'end_date', 'exam_window_start', 'exam_window_end'], [
    { batch_id: jan.id, semester_id: SEM[1], start_date: w('2026-01-15', 1).start, end_date: w('2026-01-15', 1).end, exam_window_start: w('2026-01-15', 1).exam_start, exam_window_end: w('2026-01-15', 1).exam_end },
    { batch_id: jan.id, semester_id: SEM[2], start_date: w('2026-01-15', 2).start, end_date: w('2026-01-15', 2).end, exam_window_start: istDay(-1), exam_window_end: istDay(30) },
    { batch_id: jul.id, semester_id: SEM[1], start_date: w('2026-07-15', 1).start, end_date: w('2026-07-15', 1).end, exam_window_start: istDay(-1), exam_window_end: istDay(30) },
  ], { returning: ['id'] });
  log('programme PGDBA, 2 semesters, batches Jan-2026 (now in semester 2) and Jul-2026 (semester 1)');

  // Courses, faculty, module, chapters (prerequisite chain), content (video + text note + PDF), question bank, chapter quizzes.
  const SUB = {};
  const answerKey = [];
  const published = ist('2026-01-10', '09:00');
  for (const s of PGDBA_SUBJECTS) {
    const faculty = F[s.faculty.split('.')[1]];
    const sub = await one(db, `insert into public.subjects (program_id, semester_id, code, name, credits, type, description) values ($1,$2,$3,$4,6,'core',$5) returning id`,
      [prog.id, SEM[s.semester], s.code, s.name, `${s.name}: semester ${s.semester} core course of the online PG Diploma in Business Analytics.`]);
    await insertMany(db, 'subject_faculty', ['subject_id', 'batch_id', 'faculty_id'], [jan, jul].map((b) => ({ subject_id: sub.id, batch_id: b.id, faculty_id: faculty })));
    const mod = await one(db, `insert into public.modules (subject_id, "order", title, description) values ($1, 1, $2, $3) returning id`, [sub.id, s.module, `${s.module}: ${s.chapters.map((c) => c.title).join(', ')}.`]);
    const chapters = [];
    let prev = null;
    for (const [ci, c] of s.chapters.entries()) {
      const ch = await one(db, `insert into public.chapters (module_id, "order", title, prerequisite_chapter_id, unlock_rule, estimated_hours) values ($1,$2,$3,$4,$5::jsonb,2) returning id`,
        [mod.id, ci + 1, c.title, prev, j({ type: ci === 0 ? 'none' : 'prev_quiz_passed' })]);
      prev = ch.id;
      const base = `U1-${c.title.replace(/-/g, ' ')}`;
      const text = `# ${c.title}\n\n${c.notes.map((n) => `- ${n}`).join('\n')}\n\n**Before the quiz:** watch the video, read these notes and try the worked example in your own spreadsheet. A score of 40% in the chapter quiz unlocks the next chapter.`;
      const items = await insertMany(db, 'content_items', ['chapter_id', 'type', 'title', 'order', 'primary_url', 'backup_url', 'is_downloadable', 'published_at', 'duration_seconds', 'transcript', 'video_index', 'created_by'], [
        { chapter_id: ch.id, type: 'video', title: `${base}-01`, order: 1, primary_url: VIDEO_PRIMARY, backup_url: VIDEO_BACKUPS[ci % VIDEO_BACKUPS.length], is_downloadable: false, published_at: published, duration_seconds: 1200, transcript: null, video_index: j([{ t: 0, label: 'Introduction' }, { t: 300, label: 'Concepts' }, { t: 840, label: 'Worked example' }]), created_by: faculty },
        { chapter_id: ch.id, type: 'reading', title: `${base}-02`, order: 2, primary_url: null, backup_url: null, is_downloadable: true, published_at: published, duration_seconds: 600, transcript: text, video_index: j([]), created_by: faculty },
        { chapter_id: ch.id, type: 'pdf', title: `${base}-03`, order: 3, primary_url: SAMPLE_PDF, backup_url: null, is_downloadable: true, published_at: published, duration_seconds: null, transcript: null, video_index: j([]), created_by: faculty },
      ], { returning: ['id'] });
      const qs = c.questions.map((q, qi) => ({ q: mcq(q, ci * 4 + qi), n: ci * 4 + qi + 1 }));
      const qrows = await insertMany(db, 'question_bank', ['subject_id', 'chapter_id', 'type', 'difficulty', 'body', 'answer', 'marks', 'tags', 'created_by'],
        qs.map(({ q }, qi) => ({ subject_id: sub.id, chapter_id: ch.id, type: 'mcq', difficulty: ['easy', 'medium', 'medium', 'hard'][qi], body: j(q.body), answer: j(q.answer), marks: 7, tags: ['mcq', s.code], created_by: faculty })), { returning: ['id'] });
      qs.forEach(({ q, n }, qi) => answerKey.push({ subject: s.code, name: s.name, semester: s.semester, n, text: q.body.text, key: q.key, answer: q.correctText, id: qrows[qi].id }));
      const quiz = await one(db, `insert into public.quizzes (chapter_id, subject_id, title, selection_rules, question_ids, randomise, attempts_allowed, pass_percent, time_limit_minutes, is_embedded_in_video, published, created_by)
        values ($1,$2,$3,$4::jsonb,$5,false,3,40,10,false,true,$6) returning id`, [ch.id, sub.id, `${c.title} – Chapter quiz`, j({ mode: 'explicit' }), qrows.map((r) => r.id), faculty]);
      chapters.push({ id: ch.id, title: c.title, items: items.map((x) => x.id), quiz: quiz.id, questions: qrows.map((r) => r.id), keys: qs.map(({ q }) => q.key) });
    }
    SUB[s.code] = { id: sub.id, semester: s.semester, faculty, chapters, name: s.name };
  }
  log(`courses: ${Object.keys(SUB).join(', ')} (3 chapters each: video, text note, PDF, chapter quiz)`);

  // Enrolments (as pushed from the admissions portal), mentor, cohort learning progress.
  const ENR = {};
  for (const s of Object.values(L)) {
    const batch = s.cohort === 'sem1' ? jul : jan;
    const created = s.cohort === 'sem1' ? ist('2026-07-10', '10:00') : ist('2026-01-10', '10:00');
    const eid = (await one(db, `select lms.next_enrolment_id('PGDBA', 2026) as id`)).id;
    const e = await one(db, `insert into public.enrolments (student_id, program_id, batch_id, enrolment_id, status, current_semester, created_at, status_history)
      values ($1,$2,$3,$4,'ACTIVE',1,$5,$6::jsonb) returning id, enrolment_id`, [s.id, prog.id, batch.id, eid, created, j([{ to: 'ENROLLED', at: created, by: admin, note: 'Admissions portal feed' }, { to: 'ACTIVE', at: created, by: admin }])]);
    ENR[s.local] = e;
    await db.query(`insert into public.mentor_assignments (mentor_id, student_id, batch_id) values ($1,$2,$3) on conflict (mentor_id, student_id) do update set active = true, batch_id = excluded.batch_id`, [mentor, s.id, batch.id]);
  }

  // Semester-1 exam cycle for the Jan-2026 cohort (June 2026), graded and promoted by the real SQL pipeline.
  const sem1 = PGDBA_SUBJECTS.filter((s) => s.semester === 1).map((s) => s.code);
  const sched1 = await one(db, `insert into public.exam_schedules (batch_semester_id, name, type, registration_open, registration_close) values ($1,'Term-End Examination – June 2026 (Semester 1)','term_end',$2,$3) returning id`, [bsJan1.id, ist('2026-05-20'), ist('2026-06-10', '23:59')]);
  const janCohort = Object.values(L).filter((s) => s.cohort === 'sem2');
  for (const [k, code] of sem1.entries()) {
    const S = SUB[code];
    const qids = S.chapters.flatMap((c) => c.questions).slice(0, 10);
    const keys = S.chapters.flatMap((c) => c.keys).slice(0, 10);
    const paper = await one(db, `insert into public.papers (subject_id, title, generation_rules, question_ids, set_no, total_marks, created_by, locked) values ($1,$2,$3::jsonb,$4,1,70,$5,true) returning id`, [S.id, `${code} ${S.name} – Term-End Paper (June 2026)`, j({ mcq: 10, total: 70 }), qids, S.faculty]);
    const start = ist(`2026-06-${22 + k}`, '10:00');
    const exam = await one(db, `insert into public.exams (exam_schedule_id, subject_id, starts_at, ends_at, duration_minutes, grace_minutes, paper_id, paper_ids, max_marks, pass_marks, enabled, enabled_at) values ($1,$2,$3,$4,60,10,$5,$6,70,28,true,now()) returning id`, [sched1.id, S.id, start, new Date(start.getTime() + 2 * 3600_000), paper.id, [paper.id]]);
    for (const [si, s] of janCohort.entries()) {
      await db.query(`insert into public.exam_registrations (exam_id, student_id, hall_ticket_no) values ($1,$2,$3)`, [exam.id, s.id, `HT/2026/PGDBA/${String(si + 1).padStart(4, '0')}`]);
      const answers = Object.fromEntries(qids.map((qid, qi) => [qid, qi < s.exam1 ? keys[qi] : LETTERS[(LETTERS.indexOf(keys[qi]) + 1) % 4]]));
      const st = new Date(start.getTime() + (2 + si) * 60_000);
      const a = await one(db, `insert into public.exam_attempts (exam_id, student_id, paper_id, started_at, submitted_at, last_saved_at, answers, device_info, flags, identity_check, status)
        values ($1,$2,$3,$4,$5,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,'submitted') returning id`,
        [exam.id, s.id, paper.id, st, new Date(st.getTime() + 41 * 60_000), j(answers), j({ browser: 'Chrome 126', os: 'Windows 11', webcam: true, mic: true }), j(si === 1 ? [{ t: 640, type: 'tab_switch', severity: 'low', note: 'Switched tab for 3s' }] : []), j({ face_match_score: 0.91, passed: true, liveness_passed: true, aadhaar_verified: true })]);
      await db.query(`select public.auto_grade_exam_attempt($1)`, [a.id]);
    }
  }
  await db.query(`select public.process_results($1, true, $2)`, [bsJan1.id, admin]);
  await db.query(`select public.run_promotion($1, $2)`, [bsJan1.id, admin]);
  await db.query(`update public.batch_semesters set results_published_at = $2 where id = $1`, [bsJan1.id, ist('2026-07-05', '10:00')]);
  await db.query(`update public.semester_results set published_at = $2 where batch_semester_id = $1`, [bsJan1.id, ist('2026-07-05', '10:00')]);
  const outcome = await rows(db, `select p.email, e.status, e.current_semester, sr.sgpa, sr.backlogs from public.enrolments e join public.profiles p on p.id = e.student_id left join public.semester_results sr on sr.enrolment_id = e.id where e.batch_id = $1 order by p.email`, [jan.id]);
  log(`semester-1 results (Jan-2026): ${outcome.map((o) => `${o.email.split('@')[0]} → sem ${o.current_semester} ${o.status} (SGPA ${o.sgpa}, backlogs ${o.backlogs})`).join('; ')}`);

  // Learning progress in the current semester (content completed + passed chapter quizzes, which unlock chapters).
  const progressRows = [], quizRows = [];
  for (const s of Object.values(L)) {
    const enr = await one(db, `select current_semester from public.enrolments where id = $1`, [ENR[s.local].id]);
    const current = Object.values(SUB).filter((x) => x.semester === enr.current_semester);
    const earlier = Object.values(SUB).filter((x) => x.semester < enr.current_semester);
    const items = [...earlier.flatMap((x) => x.chapters.flatMap((c) => c.items)), ...current.flatMap((x) => x.chapters.flatMap((c) => c.items)).slice(0, Math.round(current.flatMap((x) => x.chapters.flatMap((c) => c.items)).length * s.progress))];
    for (const id of items) progressRows.push({ student_id: s.id, content_item_id: id, completed: true, watch_seconds: 900, first_viewed_at: new Date(Date.now() - 20 * DAY), last_position: 0 });
    for (const x of [...earlier, ...current]) {
      const chaptersDone = x.semester < enr.current_semester ? 3 : Math.floor(3 * s.progress + 0.01);
      x.chapters.slice(0, chaptersDone).forEach((c, ci) => {
        const correct = Math.max(2, 4 - (s.i % 2));
        quizRows.push({ quiz_id: c.quiz, student_id: s.id, question_ids: c.questions, answers: j(Object.fromEntries(c.questions.map((q, qi) => [q, qi < correct ? c.keys[qi] : LETTERS[(LETTERS.indexOf(c.keys[qi]) + 1) % 4]]))), score: correct * 7, max_score: 28, passed: true, started_at: new Date(Date.now() - (15 - ci) * DAY), submitted_at: new Date(Date.now() - (15 - ci) * DAY + 8 * 60_000) });
      });
    }
  }
  await insertMany(db, 'content_progress', ['student_id', 'content_item_id', 'completed', 'watch_seconds', 'first_viewed_at', 'last_position'], progressRows, { onConflict: '(student_id, content_item_id) do nothing' });
  await insertMany(db, 'quiz_attempts', ['quiz_id', 'student_id', 'question_ids', 'answers', 'score', 'max_score', 'passed', 'started_at', 'submitted_at'], quizRows);
  log(`learning progress: ${progressRows.length} completed items, ${quizRows.length} passed quizzes`);

  // Live classes attached to chapters: one held last week (with attendance) and one coming up per running course.
  const sessions = [];
  const liveFor = [[SUB.PGDBA101, bsJul1.id, jul.id], [SUB.PGDBA102, bsJul1.id, jul.id], [SUB.PGDBA201, bsJan2.id, jan.id], [SUB.PGDBA202, bsJan2.id, jan.id]];
  for (const [k, [S, bs]] of liveFor.entries()) {
    const past = ist(istDay(-6 + k), '18:00');
    const next = ist(istDay(2 + k), '18:30');
    sessions.push({ batch_semester_id: bs, subject_id: S.id, chapter_id: S.chapters[0].id, faculty_id: S.faculty, title: `Live class: ${S.chapters[0].title}`, starts_at: past, ends_at: new Date(past.getTime() + 3600_000), provider: 'teams', join_url: `https://teams.microsoft.com/l/meetup-join/mock/pgdba-${k}-past`, recording_url: VIDEO_BACKUPS[k % VIDEO_BACKUPS.length], status: 'completed' });
    sessions.push({ batch_semester_id: bs, subject_id: S.id, chapter_id: S.chapters[1].id, faculty_id: S.faculty, title: `Live class: ${S.chapters[1].title}`, starts_at: next, ends_at: new Date(next.getTime() + 3600_000), provider: 'teams', join_url: `https://teams.microsoft.com/l/meetup-join/mock/pgdba-${k}-next`, recording_url: null, status: 'scheduled' });
  }
  const sres = await insertMany(db, 'sessions', ['batch_semester_id', 'subject_id', 'chapter_id', 'faculty_id', 'title', 'starts_at', 'ends_at', 'provider', 'join_url', 'recording_url', 'status'], sessions, { returning: ['id', 'batch_semester_id', 'status'] });
  const att = [];
  for (const sess of sres.filter((x) => x.status === 'completed')) {
    const cohort = Object.values(L).filter((s) => (sess.batch_semester_id === bsJul1.id ? s.cohort === 'sem1' : s.cohort === 'sem2' && s.local !== 'subhashree.das'));
    cohort.forEach((s, i) => att.push({ session_id: sess.id, student_id: s.id, present: !s.stale && i % 4 !== 3, duration_minutes: 52, source: 'teams' }));
  }
  await insertMany(db, 'attendance', ['session_id', 'student_id', 'present', 'duration_minutes', 'source'], att);
  log(`live classes: ${sres.length} (attached to chapters), attendance rows ${att.length}`);

  // Proctored term-end exams OPEN NOW (30-day window, 30 minutes per attempt) for testing.
  const openNow = new Date(Date.now() - 10 * 60_000);
  const closes = new Date(Date.now() + 30 * DAY);
  for (const [bs, sem, label] of [[bsJul1.id, 1, 'Semester 1'], [bsJan2.id, 2, 'Semester 2']]) {
    const sched = await one(db, `insert into public.exam_schedules (batch_semester_id, name, type, registration_open, registration_close) values ($1,$2,'term_end',$3,$4) returning id`, [bs, `Term-End Examination – ${label} (testing window)`, new Date(Date.now() - DAY), closes]);
    for (const code of PGDBA_SUBJECTS.filter((s) => s.semester === sem).map((s) => s.code)) {
      const S = SUB[code];
      const qids = S.chapters.flatMap((c) => c.questions).slice(0, 10);
      const paper = await one(db, `insert into public.papers (subject_id, title, generation_rules, question_ids, set_no, total_marks, created_by, locked) values ($1,$2,$3::jsonb,$4,1,70,$5,true) returning id`, [S.id, `${code} ${S.name} – Term-End Paper`, j({ mcq: 10, total: 70 }), qids, S.faculty]);
      await db.query(`insert into public.exams (exam_schedule_id, subject_id, starts_at, ends_at, duration_minutes, grace_minutes, paper_id, paper_ids, max_marks, pass_marks, enabled, enabled_at) values ($1,$2,$3,$4,30,5,$5,$6,70,28,true,now())`, [sched.id, S.id, openNow, closes, paper.id, [paper.id]]);
    }
  }
  log('proctored term-end exams open now for 30 days: Semester 1 (Jul-2026) and Semester 2 (Jan-2026)');

  // MBA semester 2 courses for the base seed's promoted MBA Jan-2026 cohort.
  const mba = await one(db, `select p.id, s.id as sem2 from public.programs p join public.semesters s on s.program_id = p.id and s.number = 2 where p.code = 'MBA'`);
  if (mba) {
    await db.query(`delete from public.subjects where program_id = $1 and code = any($2)`, [mba.id, MBA_SEM2.map((m) => m.code)]);
    const batches = await rows(db, `select id from public.batches where program_id = $1`, [mba.id]);
    for (const m of MBA_SEM2) {
      const fid = F[m.faculty.split('.')[1]];
      const sub = await one(db, `insert into public.subjects (program_id, semester_id, code, name, credits, type, description) values ($1,$2,$3,$4,4,'core',$5) returning id`, [mba.id, mba.sem2, m.code, m.name, `${m.name}: semester 2 core subject of the MBA programme.`]);
      await insertMany(db, 'subject_faculty', ['subject_id', 'batch_id', 'faculty_id'], batches.map((b) => ({ subject_id: sub.id, batch_id: b.id, faculty_id: fid })));
      const mod = await one(db, `insert into public.modules (subject_id, "order", title, description) values ($1,1,'Unit 1: Foundations',$2) returning id`, [sub.id, m.chapters.join(', ')]);
      let prev = null;
      for (const [ci, title] of m.chapters.entries()) {
        const ch = await one(db, `insert into public.chapters (module_id, "order", title, prerequisite_chapter_id, unlock_rule, estimated_hours) values ($1,$2,$3,$4,$5::jsonb,2) returning id`, [mod.id, ci + 1, title, prev, j({ type: ci === 0 ? 'none' : 'prev_content_completed' })]);
        prev = ch.id;
        await insertMany(db, 'content_items', ['chapter_id', 'type', 'title', 'order', 'primary_url', 'backup_url', 'is_downloadable', 'published_at', 'duration_seconds', 'transcript', 'video_index', 'created_by'], [
          { chapter_id: ch.id, type: 'video', title: `U1-${title}-01`, order: 1, primary_url: VIDEO_PRIMARY, backup_url: VIDEO_BACKUPS[ci % 3], is_downloadable: false, published_at: published, duration_seconds: 1500, transcript: null, video_index: j([{ t: 0, label: 'Introduction' }]), created_by: fid },
          { chapter_id: ch.id, type: 'reading', title: `U1-${title}-02`, order: 2, primary_url: null, backup_url: null, is_downloadable: true, published_at: published, duration_seconds: 600, transcript: `# ${title}\n\nKey ideas of **${title}** in ${m.name}: read, then discuss one Indian company example in the forum.`, video_index: j([]), created_by: fid },
        ]);
      }
    }
    log(`MBA semester 2: ${MBA_SEM2.map((m) => m.code).join(', ')}`);
  }

  // Answer key for testers (exam papers = the first 10 questions of each course, 7 marks each; pass = 40 of 100 with internal marks).
  const md = ['# PGDBA test answer key', '', 'Term-end papers use questions 1–10 of each course (7 marks each, 70 marks). Chapter quizzes use the 4 questions of the chapter.', ''];
  for (const s of PGDBA_SUBJECTS) {
    md.push(`## ${s.code} ${s.name} (Semester ${s.semester})`, '', '| # | Question | Answer |', '|---|---|---|');
    answerKey.filter((a) => a.subject === s.code).forEach((a) => md.push(`| ${a.n}${a.n <= 10 ? '' : ' (quiz only)'} | ${a.text} | **${a.key.toUpperCase()}** · ${a.answer} |`));
    md.push('');
  }
  writeFileSync(join(ROOT, 'docs', 'TEST_ANSWER_KEY.md'), md.join('\n'));
  writeFileSync(join(ROOT, 'seed', 'testing-answer-key.json'), JSON.stringify(answerKey.map(({ subject, semester, n, text, key, answer }) => ({ subject, semester, n, text, key, answer })), null, 1));

  const summary = await rows(db, `select p.email, e.enrolment_id, b.intake_label, e.current_semester, e.status from public.enrolments e join public.profiles p on p.id = e.student_id join public.batches b on b.id = e.batch_id where e.program_id = $1 order by b.intake_label desc, p.email`, [prog.id]);
  console.log('\nPGDBA learners (password ' + PASSWORD + '):');
  for (const r of summary) console.log(`  ${r.email.padEnd(42)} ${r.enrolment_id}  ${r.intake_label}  sem ${r.current_semester}  ${r.status}`);
  console.log('\nAnswer key: docs/TEST_ANSWER_KEY.md');
  log('done');
  await db.end();
}

main().catch(async (e) => {
  console.error('seed-testing failed:', e);
  try { await db.end(); } catch { /* ignore */ }
  process.exit(1);
});
