// Test data for LMS task list items 17-45 (run after the base and testing seeds). Safe to re-run: every step
// checks first and only adds what is missing.   node seed/seed-workspaces.mjs
//   helpdesk login · evaluator for PGDBA101 · CO/PO · a question paper waiting for evaluation · a discussion thread for
//   every module · tickets · an admin task · advice to a mentor · quiz due dates · a custom compliance item.
import { refuseOnRealContent } from './lib/guard.mjs';
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { makeClient, one, rows } from './lib/db.mjs';
import { PASSWORD, DOMAIN } from './data/testing.mjs';

const { DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_SECRET_KEY) { console.error('DATABASE_URL, SUPABASE_URL and SUPABASE_SECRET_KEY must be set in the root .env'); process.exit(1); }
const db = makeClient(DATABASE_URL);
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
const log = (...m) => console.log('•', ...m);
const DAY = 86_400_000;
const id = async (local) => (await one(db, `select id from public.profiles where email = $1`, [`${local}@${DOMAIN}`]))?.id;

async function ensureUser(email, name, roles) {
  let u = await one(db, `select id from public.profiles where email = $1`, [email]);
  if (!u) {
    const { data, error } = await supabase.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
    if (error) throw new Error(`createUser ${email}: ${error.message}`);
    await db.query(`insert into public.profiles (id, email, full_name) values ($1, $2, $3) on conflict (id) do nothing`, [data.user.id, email, name]);
    u = { id: data.user.id };
  }
  await db.query(`update public.profiles set roles = $2::public.user_role[], is_active = true, full_name = $3, mfa_enrolled = true where id = $1`, [u.id, roles, name]);
  return u.id;
}

await db.connect();

await refuseOnRealContent(db);
try {
  // 1. Helpdesk login (task 24)
  const helpdesk = await ensureUser(`helpdesk@${DOMAIN}`, 'SSU Helpdesk', ['helpdesk']);
  log('helpdesk login', `helpdesk@${DOMAIN}`);

  const superAdmin = await id('superadmin'), admin = await id('admin.olcell');
  const teacher = await id('odl.testteacher'), debasish = await id('faculty.debasish'), anjali = await id('faculty.anjali');
  const subj = await one(db, `select s.id, s.program_id from public.subjects s join public.programs p on p.id = s.program_id where s.code = 'PGDBA101' and p.code = 'PGDBA'`);
  if (!subj || !teacher) throw new Error('Run pnpm db:seed and pnpm db:seed:testing first');

  // 2. Evaluator: an existing faculty member, assigned per subject (task 35)
  await db.query(`insert into public.subject_evaluators (subject_id, evaluator_id, assigned_by) values ($1, $2, $3) on conflict do nothing`, [subj.id, debasish, admin]);
  await db.query(`update public.profiles set roles = array_append(roles, 'evaluator') where id = $1 and not ('evaluator' = any(roles))`, [debasish]);
  log('faculty.debasish evaluates PGDBA101');

  // 3. CO / PO for PGDBA101 (task 31)
  const haveCo = await one(db, `select count(*)::int n from public.subject_outcomes where subject_id = $1`, [subj.id]);
  if (!haveCo.n) {
    const outcomes = [
      ['CO', 'CO1', 'Explain the functions of management and the role of a manager.', 'Understand'],
      ['CO', 'CO2', 'Apply planning and decision-making tools to simple business cases.', 'Apply'],
      ['CO', 'CO3', 'Compare organisation structures and choose one for a given context.', 'Analyse'],
      ['CO', 'CO4', 'Evaluate leadership and motivation approaches for a team.', 'Evaluate'],
      ['PO', 'PO1', 'Apply business knowledge to solve managerial problems.', null],
      ['PO', 'PO2', 'Communicate clearly and work effectively in teams.', null],
      ['PO', 'PO3', 'Act ethically and responsibly in organisations.', null],
    ];
    for (const [i, [kind, code, description, bloom]] of outcomes.entries()) await db.query(`insert into public.subject_outcomes (subject_id, kind, code, description, bloom_level, "order", created_by) values ($1,$2,$3,$4,$5,$6,$7)`, [subj.id, kind, code, description, bloom, i + 1, teacher]);
    const oc = Object.fromEntries((await rows(db, `select code, id from public.subject_outcomes where subject_id = $1`, [subj.id])).map((r) => [r.code, r.id]));
    for (const [c, p, l] of [['CO1', 'PO1', 3], ['CO2', 'PO1', 3], ['CO2', 'PO2', 1], ['CO3', 'PO1', 2], ['CO3', 'PO2', 2], ['CO4', 'PO2', 3], ['CO4', 'PO3', 2]]) await db.query(`insert into public.outcome_map (co_id, po_id, level) values ($1,$2,$3) on conflict do nothing`, [oc[c], oc[p], l]);
    log('CO/PO for PGDBA101');
  }
  const co = Object.fromEntries((await rows(db, `select code, id from public.subject_outcomes where subject_id = $1 and kind = 'CO'`, [subj.id])).map((r) => [r.code, r.id]));

  // 4. A question paper waiting for the evaluator (task 35)
  if (!(await one(db, `select id from public.question_papers where subject_id = $1 and created_by = $2 limit 1`, [subj.id, teacher]))) {
    const p = await one(db, `insert into public.question_papers (subject_id, title, duration_minutes, instructions, status, version, created_by, submitted_at) values ($1, 'PGDBA101 Term-end examination (Set A)', 120, 'Answer as directed. Figures on the right show full marks.', 'in_evaluation', 1, $2, now()) returning id`, [subj.id, teacher]);
    const a = await one(db, `insert into public.question_paper_sections (paper_id, "order", title, instructions, attempt_count) values ($1, 1, 'Section A – Objective', 'Attempt all questions.', null) returning id`, [p.id]);
    const b = await one(db, `insert into public.question_paper_sections (paper_id, "order", title, instructions, attempt_count) values ($1, 2, 'Section B – Descriptive', 'Attempt any two questions.', 2) returning id`, [p.id]);
    const obj = [
      ['Which function of management sets goals and decides how to reach them?', ['Planning', 'Organising', 'Staffing', 'Controlling'], 'CO1'],
      ['A decision tree is mainly a tool for…', ['Decision making', 'Recruitment', 'Budgeting', 'Payroll'], 'CO2'],
      ['Which structure groups people by product lines?', ['Divisional', 'Functional', 'Matrix', 'Flat'], 'CO3'],
      ['Maslow’s theory is about…', ['Motivation', 'Accounting', 'Logistics', 'Pricing'], 'CO4'],
      ['Comparing actual results with standards is…', ['Controlling', 'Planning', 'Leading', 'Hiring'], 'CO1'],
    ];
    for (const [i, [text, opts, c]] of obj.entries()) await db.query(`insert into public.question_paper_questions (paper_id, section_id, "order", type, text, options, correct, marks, co_id) values ($1,$2,$3,'objective',$4,$5,$6,2,$7)`, [p.id, a.id, i + 1, text, JSON.stringify(opts.map((t, k) => ({ id: 'abcd'[k], text: t }))), ['a'], co[c]]);
    const subj3 = [
      ['Explain the planning process with an example from a business you know.', 'Steps: goals, premises, alternatives, evaluation, choice, implementation, review.', 'CO2'],
      ['Compare functional and matrix structures. When would you choose each?', 'Clarity vs flexibility; matrix for projects across functions.', 'CO3'],
      ['How would you motivate a team after a failed launch? Use one theory.', 'Any theory applied: Maslow, Herzberg, expectancy.', 'CO4'],
    ];
    for (const [i, [text, model, c]] of subj3.entries()) await db.query(`insert into public.question_paper_questions (paper_id, section_id, "order", type, text, options, correct, model_answer, marks, co_id) values ($1,$2,$3,'subjective',$4,'[]',$5,$6,10,$7)`, [p.id, b.id, i + 1, text, [], model, co[c]]);
    await db.query(`insert into public.question_paper_events (paper_id, actor_id, action, remarks, version) values ($1,$2,'submitted',null,1)`, [p.id, teacher]);
    log('question paper in evaluation', p.id);
  }

  // 5. A discussion thread for every module that has none (task 44, four quadrants)
  const mods = await rows(db, `select m.id, m.title, m."order", m.subject_id, s.code from public.modules m join public.subjects s on s.id = m.subject_id where not exists (select 1 from public.forum_threads t where t.module_id = m.id)`);
  let threads = 0;
  for (const m of mods) {
    const f = await one(db, `select faculty_id from public.subject_faculty where subject_id = $1 order by created_at limit 1`, [m.subject_id]);
    const author = f?.faculty_id ?? anjali;
    await db.query(`insert into public.forum_threads (subject_id, module_id, title, body, author_id, pinned) values ($1,$2,$3,$4,$5,true)`, [m.subject_id, m.id, `Module ${m.order} discussion: ${m.title}`, 'Share one idea from this module that you can use at work, and ask anything that is still unclear. Your teacher replies here every week.', author]);
    threads++;
  }
  log('module discussion threads added', threads);

  // 6. Quiz due dates for the calendar (task 22)
  const q = await db.query(`update public.quizzes set due_at = now() + ((3 + (abs(hashtext(id::text)) % 25)) || ' days')::interval where due_at is null and published and quiz_type = 'chapter_end' and subject_id in (select id from public.subjects where program_id = $1)`, [subj.program_id]);
  log('quiz due dates set', q.rowCount);

  // 7. Tickets (task 24) – one open on a subject, one resolved
  const pooja = await id('pooja.nayak');
  if (pooja && !(await one(db, `select id from public.support_tickets where user_id = $1 and subject_id = $2 limit 1`, [pooja, subj.id]))) {
    await db.query(`insert into public.support_tickets (user_id, category, subject, body, status, priority, subject_id) values ($1, 'academic', 'Unit 2 video stops halfway', 'The second video in Unit 2 of PGDBA101 stops at 12 minutes on my phone.', 'open', 'normal', $2)`, [pooja, subj.id]);
    await db.query(`insert into public.support_tickets (user_id, category, subject, body, status, priority, replies, first_response_at, resolved_at, assigned_to) values ($1, 'technical', 'Cannot see my hall ticket', 'The hall ticket button was greyed out.', 'resolved', 'normal', $2, now() - interval '1 day', now(), $3)`, [pooja, JSON.stringify([{ by: helpdesk, by_name: 'SSU Helpdesk', role: 'helpdesk', body: 'Hall tickets open 7 days before the exam. It is available now.', at: new Date(Date.now() - DAY).toISOString() }]), helpdesk]);
    log('tickets for pooja.nayak');
  }

  // 8. A task from the admin (task 29)
  if (!(await one(db, `select id from public.staff_tasks where assignee_id = $1 and source = 'admin' limit 1`, [teacher]))) {
    await db.query(`insert into public.staff_tasks (assignee_id, created_by, title, details, category, priority, due_at, source, subject_id, link) values ($1,$2,'Upload the Unit 3 lecture for PGDBA101','Video plus the PDF notes, before the mid-term week.','content','high', now() + interval '5 days','admin',$3,$4)`, [teacher, admin, subj.id, `/faculty/subjects/${subj.id}`]);
    log('admin task for odl.testteacher');
  }

  // 9. Advice to a mentor (task 38)
  const rahul = await id('rahul.behera');
  const m = rahul ? await one(db, `select mentor_id from public.mentor_assignments where student_id = $1 and active limit 1`, [rahul]) : null;
  if (m && !(await one(db, `select id from public.mentor_advice where student_id = $1 limit 1`, [rahul]))) {
    await db.query(`insert into public.mentor_advice (student_id, mentor_id, faculty_id, subject_id, advice) values ($1,$2,$3,$4,'Missed the last two live classes and has not tried the Unit 1 quiz. Please check in this week.')`, [rahul, m.mentor_id, teacher, subj.id]);
    log('advice for rahul.behera’s mentor');
  }

  // 10. A custom compliance item (task 42)
  if (!(await one(db, `select id from public.compliance_items limit 1`))) {
    await db.query(`insert into public.compliance_items (section, item, status, where_text, note, must_comply, due_date, created_by) values ('University', 'Annual accessibility audit of all course videos (captions present)', 'In progress', '/admin/coverage', 'Owner: OL Cell', true, (now() + interval '60 days')::date, $1)`, [superAdmin]);
    log('custom compliance item');
  }

  const cov = await one(db, `select count(*)::int modules,
      count(*) filter (where exists (select 1 from public.chapters c join public.content_items i on i.chapter_id = c.id where c.module_id = m.id and i.type in ('pdf','reading') and i.published_at is not null and i.deleted_at is null))::int elm,
      count(*) filter (where exists (select 1 from public.chapters c join public.content_items i on i.chapter_id = c.id where c.module_id = m.id and i.type = 'video' and i.published_at is not null and i.deleted_at is null))::int video,
      count(*) filter (where exists (select 1 from public.forum_threads t where t.module_id = m.id))::int discussion,
      count(*) filter (where exists (select 1 from public.chapters c join public.quizzes z on z.chapter_id = c.id where c.module_id = m.id and z.published))::int assessment
    from public.modules m`);
  log('four-quadrant coverage', JSON.stringify(cov));
} finally { await db.end(); }
