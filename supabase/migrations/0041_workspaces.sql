-- LMS task list 17-45 (December 2026), part 1: support, tasks, outcomes, question papers, mentors, compliance.
-- Additive: the previously deployed app keeps working on this schema.

-- ============ Support tickets (24) ============
create sequence if not exists public.support_ticket_seq;
alter table public.support_tickets add column if not exists ticket_no text;
alter table public.support_tickets add column if not exists priority text not null default 'normal' check (priority in ('low','normal','high'));
alter table public.support_tickets add column if not exists subject_id uuid references public.subjects(id) on delete set null;
alter table public.support_tickets add column if not exists first_response_at timestamptz;
alter table public.support_tickets add column if not exists resolved_at timestamptz;
create or replace function lms.set_ticket_no() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ticket_no is null then new.ticket_no := 'SSU-' || lpad(nextval('public.support_ticket_seq')::text, 5, '0'); end if;
  return new;
end $$;
drop trigger if exists support_ticket_no on public.support_tickets;
create trigger support_ticket_no before insert on public.support_tickets for each row execute function lms.set_ticket_no();
update public.support_tickets set ticket_no = 'SSU-' || lpad(nextval('public.support_ticket_seq')::text, 5, '0') where ticket_no is null;
create unique index if not exists support_tickets_no_key on public.support_tickets(ticket_no);
create index if not exists support_tickets_user_idx on public.support_tickets(user_id, updated_at desc);

-- Learners a faculty member teaches (their programme, and their batch when the assignment is batch-specific).
create or replace function lms.taught_student_ids() returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct e.student_id from public.subject_faculty sf
    join public.subjects s on s.id = sf.subject_id
    join public.enrolments e on e.program_id = s.program_id and (sf.batch_id is null or sf.batch_id = e.batch_id)
   where sf.faculty_id = auth.uid();
$$;
revoke all on function lms.taught_student_ids() from public;
grant execute on function lms.taught_student_ids() to authenticated;
drop policy if exists support_tickets_staff_read on public.support_tickets;
create policy support_tickets_staff_read on public.support_tickets for select to authenticated
  using (lms.has_any_role(array['helpdesk']::public.user_role[]) or assigned_to = auth.uid()
    or user_id in (select lms.taught_student_ids()) or user_id in (select lms.mentee_ids()));

-- ============ Staff tasks (29) - server-only tables: RLS on, no policies ============
create table if not exists public.task_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null, details text, category text not null default 'teaching',
  recurrence text not null default 'once' check (recurrence in ('once','weekly','monthly')),
  per_subject boolean not null default true, due_in_days int not null default 7 check (due_in_days between 0 and 180),
  link text, active boolean not null default true, created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.staff_tasks (
  id uuid primary key default gen_random_uuid(),
  assignee_id uuid not null references public.profiles(id) on delete cascade,
  title text not null, details text, category text not null default 'teaching',
  subject_id uuid references public.subjects(id) on delete cascade,
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  status text not null default 'todo' check (status in ('todo','in_progress','on_hold','done')),
  source text not null default 'manual' check (source in ('manual','admin','default','recurring','ticket','doubt','paper')),
  source_ref text, link text, remark text, due_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists staff_tasks_source_key on public.staff_tasks(assignee_id, source, source_ref);
create index if not exists staff_tasks_assignee_idx on public.staff_tasks(assignee_id, status, due_at);
alter table public.task_templates enable row level security;
alter table public.staff_tasks enable row level security;

-- ============ Course and programme outcomes (31) ============
create table if not exists public.subject_outcomes (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  kind text not null check (kind in ('CO','PO')), code text not null, description text not null,
  bloom_level text, "order" int not null default 1,
  created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(),
  unique (subject_id, code)
);
create table if not exists public.outcome_map (
  co_id uuid not null references public.subject_outcomes(id) on delete cascade,
  po_id uuid not null references public.subject_outcomes(id) on delete cascade,
  level int not null check (level between 1 and 3), primary key (co_id, po_id)
);
alter table public.subject_outcomes enable row level security;
alter table public.outcome_map enable row level security;
drop policy if exists outcomes_read on public.subject_outcomes;
create policy outcomes_read on public.subject_outcomes for select to authenticated using (lms.is_staff() or subject_id in (select lms.my_subject_ids()));

-- ============ Question papers (35) - no policy at all, so no API client (student or staff) can read them ============
create table if not exists public.subject_evaluators (
  subject_id uuid not null references public.subjects(id) on delete cascade,
  evaluator_id uuid not null references public.profiles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(),
  primary key (subject_id, evaluator_id)
);
create table if not exists public.question_papers (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null, duration_minutes int not null default 180 check (duration_minutes between 10 and 600), instructions text,
  status text not null default 'draft' check (status in ('draft','in_evaluation','changes_requested','evaluated','approved')),
  version int not null default 1, evaluator_id uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id), submitted_at timestamptz,
  evaluated_by uuid references public.profiles(id), evaluated_at timestamptz,
  approved_by uuid references public.profiles(id), approved_at timestamptz,
  exam_paper_id uuid references public.papers(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.question_paper_sections (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.question_papers(id) on delete cascade,
  "order" int not null, title text not null, instructions text, attempt_count int check (attempt_count is null or attempt_count > 0)
);
create table if not exists public.question_paper_questions (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.question_papers(id) on delete cascade,
  section_id uuid not null references public.question_paper_sections(id) on delete cascade,
  "order" int not null, type text not null check (type in ('objective','subjective')), text text not null,
  options jsonb not null default '[]', correct text[] not null default '{}', model_answer text,
  marks numeric not null check (marks > 0 and marks <= 100), co_id uuid references public.subject_outcomes(id) on delete set null
);
create table if not exists public.question_paper_events (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.question_papers(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null, action text not null, remarks text, version int, created_at timestamptz not null default now()
);
create index if not exists qp_sections_idx on public.question_paper_sections(paper_id, "order");
create index if not exists qp_questions_idx on public.question_paper_questions(paper_id, section_id, "order");
alter table public.subject_evaluators enable row level security;
alter table public.question_papers enable row level security;
alter table public.question_paper_sections enable row level security;
alter table public.question_paper_questions enable row level security;
alter table public.question_paper_events enable row level security;
-- An approved paper becomes an exam paper. Its questions are sealed: never used by quizzes, hidden from every
-- API client except admins, and only papers that went through approval can be attached to an exam.
alter table public.question_bank add column if not exists exam_only boolean not null default false;
alter table public.papers add column if not exists approved boolean not null default false;
update public.papers set approved = true where not approved;
drop policy if exists question_bank_sealed on public.question_bank;
create policy question_bank_sealed on public.question_bank as restrictive for all to authenticated using (not exam_only or lms.is_admin()) with check (not exam_only or lms.is_admin());

-- ============ Mentors: random allocation (40) and faculty advice (38) ============
create or replace function public.assign_mentor(p_student_id uuid, p_batch_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare cap int; m uuid;
begin
  -- Already has an active mentor: keep it (one mentor per learner).
  select mentor_id into m from public.mentor_assignments where student_id = p_student_id and active limit 1;
  if m is not null then return m; end if;
  select coalesce((value)::int, 250) into cap from public.platform_settings where key = 'mentor_cap';
  -- Random among active mentors who are still under the learner limit.
  select p.id into m from public.profiles p
    left join public.mentor_assignments ma on ma.mentor_id = p.id and ma.active
    where 'mentor' = any(p.roles) and p.is_active
    group by p.id having count(ma.id) < coalesce(cap, 250)
    order by random() limit 1;
  if m is null then return null; end if;
  insert into public.mentor_assignments(mentor_id, student_id, batch_id) values (m, p_student_id, p_batch_id)
    on conflict (mentor_id, student_id) do update set active = true, batch_id = excluded.batch_id;
  return m;
end $$;
create table if not exists public.mentor_advice (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  faculty_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  advice text not null, status text not null default 'open' check (status in ('open','done')), mentor_note text,
  created_at timestamptz not null default now(), closed_at timestamptz
);
alter table public.mentor_advice enable row level security;

-- ============ Four quadrants: a discussion per module (44) ============
alter table public.forum_threads add column if not exists module_id uuid references public.modules(id) on delete set null;
create index if not exists forum_threads_module_idx on public.forum_threads(module_id);

-- ============ Compliance checklist: items added by the super admin (42) ============
create table if not exists public.compliance_items (
  id uuid primary key default gen_random_uuid(), section text not null, item text not null,
  status text not null default 'Planned' check (status in ('Planned','In progress','Done')), where_text text, note text,
  must_comply boolean not null default false, due_date date, created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.compliance_items enable row level security;

-- ============ CAPTCHA: each solved challenge works once (27) ============
create table if not exists public.captcha_used (challenge text primary key, expires_at timestamptz not null);
alter table public.captcha_used enable row level security;

-- ============ Notification links that led to "page not found" (28) ============
update public.notifications n set link = case when 'student' = any(p.roles) then '/student/classes' else '/faculty/sessions' end
  from public.profiles p where p.id = n.user_id and n.link like '/student/classes/%';
update public.notifications set link = '/student/assignments' where link = '/student/assessments';
update public.notifications set link = '/student/classes' where link = '/student/sessions';

-- ============ Notification templates ============
insert into public.notification_templates(key, subject, body, sms, channels) values
 ('ticket_created', 'Ticket {{ticket_no}} received – {{subject}}', E'Dear {{name}}, we have received your request "{{subject}}". Your ticket number is {{ticket_no}}.\n\nYou can follow it and reply under Helpcenter and Support.', null, '{dashboard,email}'),
 ('ticket_new_staff', 'New ticket {{ticket_no}} – {{subject}}', E'{{name}} ({{who}}) raised a {{category}} ticket:\n\n"{{message}}"', null, '{dashboard,email}'),
 ('ticket_reply', 'Reply on ticket {{ticket_no}} – {{subject}}', E'{{by}} replied:\n\n"{{message}}"', null, '{dashboard,email}'),
 ('ticket_resolved', 'Ticket {{ticket_no}} resolved – {{subject}}', E'Your ticket has been marked resolved. Reply to it if you still need help and it will reopen.', null, '{dashboard,email}'),
 ('task_assigned', 'New task – {{title}}', E'{{by}} assigned you a task: {{title}}{{due}}.\n\n{{details}}', null, '{dashboard,email}'),
 ('mentor_advice', 'Advice from {{faculty}} about {{student}}', E'{{faculty}} ({{subject}}) asks you to speak with {{student}}:\n\n"{{message}}"', null, '{dashboard,email}'),
 ('learner_inactive', '{{name}} has not signed in for {{days}} days', E'{{name}} ({{enrolment_id}}) last signed in {{days}} days ago. A friendly message or call may help them get back on track.', null, '{dashboard,email}'),
 ('paper_submitted', 'Question paper to review – {{subject}}', E'{{by}} sent "{{title}}" for evaluation. Open Question papers to review it.', null, '{dashboard,email}'),
 ('paper_changes', 'Changes requested – {{title}}', E'{{by}} sent the paper back with remarks:\n\n"{{message}}"', null, '{dashboard,email}'),
 ('paper_evaluated', 'Question paper ready for approval – {{subject}}', E'"{{title}}" passed evaluation by {{by}} and needs super admin approval.', null, '{dashboard,email}'),
 ('paper_approved', 'Question paper approved – {{title}}', E'"{{title}}" has been approved and sealed for the examination.', null, '{dashboard,email}'),
 ('grace_requested', 'Grace marks to approve – {{student}}', E'{{by}} asked to add {{marks}} grace mark(s) for {{student}} in {{subject}}. Reason: {{message}}', null, '{dashboard,email}'),
 ('grace_decided', 'Grace marks {{decision}} – {{student}}', E'Your request for {{marks}} grace mark(s) for {{student}} in {{subject}} was {{decision}}. {{message}}', null, '{dashboard,email}'),
 ('result_revised', 'Your result was updated – {{subject}}', E'Dear {{name}}, your result in {{subject}} has been updated. See Results for the revised marks.', null, '{dashboard,email}')
on conflict (key) do update set subject = excluded.subject, body = excluded.body, channels = excluded.channels;

-- ============ Default tasks for faculty (29) ============
insert into public.task_templates(title, details, category, recurrence, per_subject, due_in_days, link)
select * from (values
 ('Upload lecture videos and ELM', 'Every module needs a video lecture and reading material.', 'content', 'monthly', true, 14, '/faculty/subjects/{subject}'),
 ('Prepare chapter quizzes', 'Each chapter needs an end-of-chapter quiz; the next chapter opens when it is passed.', 'quiz', 'monthly', true, 14, '/faculty/quizzes'),
 ('Start or reply to a module discussion', 'Keep one discussion alive per module.', 'forum', 'weekly', true, 7, '/faculty/forums'),
 ('Add course and programme outcomes', 'COs are needed to tag exam questions.', 'outcomes', 'once', true, 14, '/faculty/subjects/{subject}/outcomes'),
 ('Prepare the question paper', 'Set the paper, tag each question with a CO and send it for evaluation.', 'exam', 'once', true, 45, '/faculty/question-papers'),
 ('Contact learners who are falling behind', 'Check the at-risk list and advise the mentor where needed.', 'learners', 'weekly', false, 7, '/faculty/students?risk=1')
) v(title, details, category, recurrence, per_subject, due_in_days, link)
where not exists (select 1 from public.task_templates);
