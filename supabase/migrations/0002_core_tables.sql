-- SSU ODL LMS — 0002: core tables
-- Convention: every table has id uuid pk, created_at, updated_at; soft delete via deleted_at where sensible.

-- ================= People =================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  roles public.user_role[] not null default '{student}',
  full_name text not null default '',
  email text unique,
  mobile text,
  photo_url text,
  address jsonb default '{}'::jsonb,
  dob date,
  gender text,
  category text,
  aadhaar_verified boolean not null default false,
  aadhaar_ref text,                       -- verification token only; never the raw number
  identity_provider text default 'email', -- email | google | entra
  mfa_enrolled boolean not null default false,
  low_bandwidth boolean not null default false,
  last_login_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_roles_idx on public.profiles using gin(roles);
create index profiles_name_trgm on public.profiles using gin(full_name gin_trgm_ops);

-- ================= Academic structure =================
create table public.programs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                 -- MBA, MCA, BBA
  name text not null,
  level text not null default 'PG',          -- UG | PG
  duration_semesters int not null default 4,
  total_credits int not null default 0,
  fee_structure jsonb not null default '{"currency":"INR","instalments":[]}'::jsonb,
  eligibility_criteria jsonb not null default '{}'::jsonb,
  promotion_rules jsonb not null default '{"min_credit_percent":50,"max_backlogs":2,"no_fee_dues":true}'::jsonb,
  degree_rules jsonb not null default '{"all_semesters_passed":true,"project_required":true,"no_dues":true,"min_duration_semesters":4}'::jsonb,
  grading_scheme jsonb not null default '[{"min":90,"grade":"O","points":10},{"min":80,"grade":"A+","points":9},{"min":70,"grade":"A","points":8},{"min":60,"grade":"B+","points":7},{"min":50,"grade":"B","points":6},{"min":40,"grade":"C","points":5},{"min":0,"grade":"F","points":0}]'::jsonb,
  pass_percent numeric not null default 40,
  internal_weightage jsonb not null default '{"quiz":30,"assignment":40,"forum":10,"attendance":20,"internal_share":30,"external_share":70}'::jsonb,
  certificate_template jsonb not null default '{}'::jsonb,
  description text,
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete cascade,
  intake_label text not null,                -- "Jul-2026"
  start_date date not null,
  end_date date,
  status text not null default 'upcoming',   -- upcoming | running | completed
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (program_id, intake_label)
);

create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete cascade,
  number int not null,
  credits_required int not null default 0,
  created_at timestamptz not null default now(),
  unique (program_id, number)
);

create table public.batch_semesters (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  exam_window_start date,
  exam_window_end date,
  results_published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (batch_id, semester_id)
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  code text not null,
  name text not null,
  credits int not null default 4,
  type public.subject_type not null default 'core',
  description text,
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (program_id, code)
);

create table public.subject_faculty (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete cascade,
  faculty_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (subject_id, batch_id, faculty_id)
);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  "order" int not null default 1,
  title text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  "order" int not null default 1,
  title text not null,
  prerequisite_chapter_id uuid references public.chapters(id) on delete set null,
  unlock_rule jsonb not null default '{"type":"prev_quiz_passed"}'::jsonb,
  estimated_hours numeric default 2,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  type public.content_type not null,
  title text not null,                                -- Unit-Topic-Seq convention enforced in app + check
  "order" int not null default 1,
  primary_url text,
  backup_url text,
  file_ref text,
  version int not null default 1,
  is_downloadable boolean not null default false,
  published_at timestamptz,
  duration_seconds int,
  transcript text,
  video_index jsonb default '[]'::jsonb,              -- [{t:seconds,label}]
  created_by uuid references public.profiles(id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index content_items_chapter_idx on public.content_items(chapter_id);

create table public.content_versions (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references public.content_items(id) on delete cascade,
  version int not null,
  file_ref text,
  primary_url text,
  backup_url text,
  changed_by uuid references public.profiles(id),
  change_note text,
  created_at timestamptz not null default now()
);

-- ================= Assessment building blocks =================
create table public.question_bank (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  chapter_id uuid references public.chapters(id) on delete set null,
  type public.question_type not null,
  difficulty text not null default 'medium',          -- easy | medium | hard
  body jsonb not null,                                -- {text, options?, pairs?}
  answer jsonb,                                       -- {correct:[...]} / {pairs}
  marks numeric not null default 1,
  tags text[] default '{}',
  created_by uuid references public.profiles(id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index question_bank_subject_idx on public.question_bank(subject_id, chapter_id);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid references public.chapters(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete cascade,
  title text not null,
  selection_rules jsonb not null default '{"count":5,"difficulty":{"easy":2,"medium":2,"hard":1}}'::jsonb,
  question_ids uuid[] default '{}',
  randomise boolean not null default true,
  attempts_allowed int not null default 3,
  pass_percent numeric not null default 40,
  time_limit_minutes int,
  is_embedded_in_video boolean not null default false,
  video_timestamp int,
  content_item_id uuid references public.content_items(id) on delete set null,
  published boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  question_ids uuid[] default '{}',
  answers jsonb default '{}'::jsonb,
  score numeric,
  max_score numeric,
  passed boolean,
  created_at timestamptz not null default now()
);
create index quiz_attempts_student_idx on public.quiz_attempts(student_id, quiz_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  chapter_id uuid references public.chapters(id) on delete set null,
  title text not null,
  instructions text,
  rubric jsonb not null default '[]'::jsonb,         -- [{criterion, max}]
  due_at timestamptz,
  resubmission_rule jsonb not null default '{"allowed":1,"late_penalty_percent":10,"late_days":3}'::jsonb,
  turnitin_enabled boolean not null default true,
  peer_review boolean not null default false,
  group_assignment boolean not null default false,
  max_marks numeric not null default 100,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  file_ref text,
  text_answer text,
  submitted_at timestamptz not null default now(),
  attempt_no int not null default 1,
  similarity_score numeric,
  similarity_report_url text,
  marks numeric,
  rubric_scores jsonb default '{}'::jsonb,
  feedback text,
  graded_by uuid references public.profiles(id),
  graded_at timestamptz,
  peer_reviews jsonb default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index submissions_student_idx on public.submissions(student_id, assignment_id);

-- ================= Admissions & enrolment =================
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  tracking_id text not null unique default lms.gen_tracking_id(),
  program_id uuid not null references public.programs(id),
  batch_id uuid references public.batches(id),
  user_id uuid references public.profiles(id),
  applicant jsonb not null default '{}'::jsonb,       -- personal details
  academic_history jsonb not null default '[]'::jsonb,
  documents jsonb not null default '{}'::jsonb,
  email text,
  mobile text,
  email_verified_at timestamptz,
  mobile_verified_at timestamptz,
  aadhaar_verified boolean not null default false,
  aadhaar_ref text,
  consent_accepted_at timestamptz,
  privacy_version text,
  eligibility_check jsonb default '{}'::jsonb,
  status public.application_status not null default 'DRAFT',
  current_step int not null default 1,
  remarks jsonb not null default '[]'::jsonb,         -- [{by, at, text}]
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index applications_status_idx on public.applications(status, program_id);

create table public.application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  type text not null,                                 -- photo, signature, id_proof, marksheet_10, ...
  file_ref text not null,
  verification_status text not null default 'pending',-- pending | accepted | rejected | reupload_requested
  verifier_id uuid references public.profiles(id),
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  application_id uuid references public.applications(id),
  program_id uuid not null references public.programs(id),
  batch_id uuid not null references public.batches(id),
  enrolment_id text not null unique,                  -- SSU/OL/MBA/2026/0001
  current_semester int not null default 1,
  status public.student_status not null default 'ENROLLED',
  status_history jsonb not null default '[]'::jsonb,
  credits_earned int not null default 0,
  cgpa numeric,
  workspace_email text,
  id_card_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, program_id, batch_id)
);
create index enrolments_batch_idx on public.enrolments(batch_id, status);

create table public.status_transitions (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,                          -- application | enrolment
  entity_id uuid not null,
  from_status text,
  to_status text not null,
  actor_id uuid references public.profiles(id),
  reason text,
  created_at timestamptz not null default now()
);
create index status_transitions_entity_idx on public.status_transitions(entity_type, entity_id);

create table public.mentor_assignments (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  batch_id uuid references public.batches(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (mentor_id, student_id)
);

create table public.mentor_interactions (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id),
  student_id uuid not null references public.profiles(id),
  channel text not null default 'call',               -- call | email | chat | meeting
  note text,
  escalated boolean not null default false,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null default 'tutorial',              -- batch | tutorial | mentor | project | community | breakout
  batch_id uuid references public.batches(id),
  subject_id uuid references public.subjects(id),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- ================= Timetable & live classes =================
create table public.academic_calendar (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references public.batches(id) on delete cascade,
  program_id uuid references public.programs(id) on delete cascade,
  event_type text not null,                           -- holiday | exam | deadline | event | semester_start | semester_end
  title text not null,
  date date not null,
  end_date date,
  notify_before_days int default 1,
  created_at timestamptz not null default now()
);

create table public.timetable_templates (
  id uuid primary key default gen_random_uuid(),
  batch_semester_id uuid not null references public.batch_semesters(id) on delete cascade,
  weekly_grid jsonb not null default '[]'::jsonb,     -- [{day:1..7, start:"18:00", end:"19:00", subject_id, faculty_id}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (batch_semester_id)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  batch_semester_id uuid not null references public.batch_semesters(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  faculty_id uuid references public.profiles(id),
  title text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  provider public.session_provider not null default 'teams',
  join_url text,
  teams_meeting_id text,
  recording_url text,
  audio_only boolean not null default false,
  status text not null default 'scheduled',           -- scheduled | live | completed | cancelled
  attendance_synced_at timestamptz,
  is_guest_session boolean not null default false,
  guest_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sessions_time_idx on public.sessions(batch_semester_id, starts_at);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz,
  left_at timestamptz,
  duration_minutes int default 0,
  present boolean not null default true,
  source text not null default 'teams_report',        -- teams_report | manual
  created_at timestamptz not null default now(),
  unique (session_id, student_id)
);

create table public.session_chat (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  message text not null,
  created_at timestamptz not null default now()
);

-- ================= Exams =================
create table public.exam_schedules (
  id uuid primary key default gen_random_uuid(),
  batch_semester_id uuid not null references public.batch_semesters(id) on delete cascade,
  name text not null,
  type public.exam_type not null default 'term_end',
  registration_open timestamptz,
  registration_close timestamptz,
  created_at timestamptz not null default now()
);

create table public.papers (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  generation_rules jsonb not null default '{}'::jsonb,
  question_ids uuid[] not null default '{}',
  set_no int not null default 1,
  total_marks numeric,
  created_by uuid references public.profiles(id),
  locked boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  exam_schedule_id uuid not null references public.exam_schedules(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  duration_minutes int not null default 120,
  paper_id uuid references public.papers(id),
  paper_ids uuid[] default '{}',                      -- multiple sets
  proctoring_config jsonb not null default '{"ai_monitoring":true,"eye_tracking":true,"face_match":true,"tab_switch_limit":3,"audio":true}'::jsonb,
  max_marks numeric not null default 70,
  pass_marks numeric not null default 28,
  grace_minutes int not null default 10,
  created_at timestamptz not null default now()
);

create table public.exam_registrations (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  hall_ticket_no text not null,
  hall_ticket_pdf_ref text,
  created_at timestamptz not null default now(),
  unique (exam_id, student_id)
);

create table public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  paper_id uuid references public.papers(id),
  started_at timestamptz,
  submitted_at timestamptz,
  last_saved_at timestamptz,
  answers jsonb not null default '{}'::jsonb,
  scratchpad_data jsonb not null default '{}'::jsonb,
  proctoring_session_id uuid,
  device_info jsonb default '{}'::jsonb,
  ip text,
  flags jsonb not null default '[]'::jsonb,
  identity_check jsonb default '{}'::jsonb,           -- {photo_ref, id_ref, face_match_score, aadhaar_verified}
  status text not null default 'not_started',         -- not_started | in_progress | submitted | terminated | auto_submitted
  auto_score numeric,
  created_at timestamptz not null default now(),
  unique (exam_id, student_id)
);

create table public.evaluations (
  id uuid primary key default gen_random_uuid(),
  exam_attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  evaluator_id uuid references public.profiles(id),
  marks jsonb not null default '{}'::jsonb,           -- {question_id: marks}
  total numeric,
  moderated_by uuid references public.profiles(id),
  moderated_total numeric,
  status text not null default 'assigned',            -- assigned | in_progress | submitted | moderated | re_evaluation
  re_evaluation_request jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.results (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments(id) on delete cascade,
  batch_semester_id uuid not null references public.batch_semesters(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  internal_marks numeric default 0,
  external_marks numeric default 0,
  total numeric default 0,
  grade text,
  grade_points numeric,
  status public.result_status not null default 'pending',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (enrolment_id, batch_semester_id, subject_id)
);

create table public.semester_results (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments(id) on delete cascade,
  batch_semester_id uuid not null references public.batch_semesters(id) on delete cascade,
  sgpa numeric,
  credits_earned int default 0,
  backlogs int default 0,
  outcome text,                                       -- promoted | backlog
  override_reason text,
  marksheet_ref text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (enrolment_id, batch_semester_id)
);

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments(id) on delete cascade,
  type public.certificate_type not null,
  pdf_ref text,
  qr_token text not null unique default encode(gen_random_bytes(16),'hex'),
  sha256 text,
  issued_at timestamptz not null default now(),
  issued_by uuid references public.profiles(id),
  verification_url text,
  valid boolean not null default true,
  meta jsonb default '{}'::jsonb
);

-- ================= Money =================
create table public.fee_heads (
  id uuid primary key default gen_random_uuid(),
  program_id uuid references public.programs(id) on delete cascade,
  name text not null,
  amount numeric not null,
  semester int,
  instalment_no int default 1,
  due_days int default 15,
  created_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  application_id uuid references public.applications(id),
  enrolment_id uuid references public.enrolments(id),
  invoice_no text not null unique,
  description text,
  line_items jsonb not null default '[]'::jsonb,
  amount numeric not null,
  due_at timestamptz,
  status text not null default 'due',                 -- due | paid | overdue | cancelled | refunded
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index invoices_student_idx on public.invoices(student_id, status);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  student_id uuid not null references public.profiles(id),
  gateway text not null default 'razorpay',
  order_id text,
  payment_id text,
  amount numeric not null,
  status text not null default 'created',             -- created | captured | failed
  receipt_no text,
  receipt_pdf_ref text,
  raw jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id),
  student_id uuid not null references public.profiles(id),
  amount numeric not null,
  reason text,
  status text not null default 'requested',           -- requested | approved | rejected | processed
  approver_id uuid references public.profiles(id),
  gateway_refund_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ================= Platform =================
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  scope public.announcement_scope not null default 'global',
  program_id uuid references public.programs(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete cascade,
  channels public.notification_channel[] not null default '{dashboard}',
  scheduled_at timestamptz,
  sent_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  payload jsonb default '{}'::jsonb,
  read_at timestamptz,
  delivered_channels public.notification_channel[] not null default '{dashboard}',
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, read_at);

create table public.notification_templates (
  key text primary key,
  subject text not null,
  body text not null,
  sms text,
  channels public.notification_channel[] not null default '{dashboard,email}',
  updated_at timestamptz not null default now()
);

create table public.forum_threads (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  title text not null,
  body text,
  author_id uuid not null references public.profiles(id),
  pinned boolean not null default false,
  locked boolean not null default false,
  likes int not null default 0,
  reply_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.forum_threads(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  parent_id uuid references public.forum_posts(id) on delete cascade,
  body text not null,
  likes int not null default 0,
  faculty_pinned boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room text not null,                                 -- content:<content_item_id> | group:<group_id> | dm:<a>:<b> | mentor:<mentor_id>
  sender_id uuid not null references public.profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);
create index chat_room_idx on public.chat_messages(room, created_at);

create table public.journals (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  body text not null,
  shared_with_faculty boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.wikis (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null,
  body text not null default '',
  version int not null default 1,
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.wiki_revisions (
  id uuid primary key default gen_random_uuid(),
  wiki_id uuid not null references public.wikis(id) on delete cascade,
  version int not null,
  body text not null,
  edited_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.content_feedback (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references public.content_items(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  reaction text,                                      -- like | dislike
  rating int check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (content_item_id, student_id)
);

create table public.content_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  content_item_id uuid not null references public.content_items(id) on delete cascade,
  watch_seconds int not null default 0,
  completed boolean not null default false,
  last_position int default 0,
  first_viewed_at timestamptz default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, content_item_id)
);

create table public.chapter_unlocks (
  student_id uuid not null references public.profiles(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  unlocked_by uuid references public.profiles(id),
  reason text,
  created_at timestamptz not null default now(),
  primary key (student_id, chapter_id)
);

create table public.activity_logs (
  id bigint generated always as identity primary key,
  user_id uuid,
  role text,
  action text not null,
  entity_type text,
  entity_id text,
  ip text,
  user_agent text,
  device_fingerprint text,
  meta jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_user_idx on public.activity_logs(user_id, created_at desc);
create index activity_logs_action_idx on public.activity_logs(action, created_at desc);

create table public.compliance_documents (
  id uuid primary key default gen_random_uuid(),
  checklist_section text not null,                    -- A1, E, G, ...
  title text not null,
  slug text unique,
  body_md text,
  file_ref text,
  version text not null default '1.0',
  approved_by text,
  effective_from date default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.help_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  audience text not null default 'all',               -- all | student | faculty | admin | mentor
  title text not null,
  body_md text not null,
  "order" int default 1,
  updated_at timestamptz not null default now()
);

create table public.proctoring_sessions (
  id uuid primary key default gen_random_uuid(),
  exam_attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  vendor text not null default 'mock',
  session_ref text,
  video_ref text,
  flags jsonb not null default '[]'::jsonb,           -- [{t, type, severity, note}]
  retention_until date not null,
  legal_hold boolean not null default false,
  proctor_notes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table public.data_retention (
  entity text primary key,
  retain_years int not null,
  note text,
  updated_at timestamptz not null default now()
);

create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  category text not null default 'technical',
  subject text not null,
  body text not null,
  status text not null default 'open',                -- open | in_progress | resolved
  assigned_to uuid references public.profiles(id),
  replies jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.feedback_forms (
  id uuid primary key default gen_random_uuid(),
  type text not null,                                 -- end_of_subject | end_of_semester
  subject_id uuid references public.subjects(id),
  batch_semester_id uuid references public.batch_semesters(id),
  student_id uuid not null references public.profiles(id),
  ratings jsonb not null default '{}'::jsonb,
  comments text,
  created_at timestamptz not null default now()
);

create table public.course_reviews (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  reviewer_id uuid references public.profiles(id),
  checklist jsonb not null default '{}'::jsonb,
  due_date date,
  completed_at timestamptz,
  outcome text,
  notes text,
  created_at timestamptz not null default now()
);

create table public.badges (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  key text not null,
  label text not null,
  awarded_at timestamptz not null default now(),
  unique (student_id, key)
);

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key_hash text not null,
  prefix text not null,
  scopes text[] not null default '{}',                -- erp:read, exam:write, proctoring:webhook, payment:webhook, turnitin:webhook
  last_used_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.otp_codes (
  id uuid primary key default gen_random_uuid(),
  target text not null,                               -- email or mobile
  channel text not null,                              -- email | sms
  code text not null,
  purpose text not null default 'verify',
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);

-- ================= updated_at triggers =================
do $$
declare t text;
begin
  for t in select table_name from information_schema.columns
           where table_schema='public' and column_name='updated_at'
  loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function lms.set_updated_at()', t);
  end loop;
end $$;

-- ================= Default data =================
insert into public.data_retention(entity, retain_years, note) values
 ('proctoring_sessions', 5, 'UGC: proctored exam data retained minimum 5 years from exam date'),
 ('exam_attempts', 5, 'Exam answer data retained minimum 5 years'),
 ('activity_logs', 3, 'Audit logs'),
 ('applications', 2, 'Unsuccessful applications purged after 2 years'),
 ('chat_messages', 2, 'Chat history');

insert into public.platform_settings(key, value) values
 ('branding', '{"name":"Sri Sri University Online","short":"SSU Online","primary":"#7A1F14","accent":"#C9A227","logo":"/brand/ssu-logo.png"}'),
 ('enrolment_id_pattern', '"SSU/OL/{PROGRAM}/{YEAR}/{SEQ:4}"'),
 ('mentor_cap', '250'),
 ('download_default', 'false'),
 ('server_location', '{"provider":"Supabase (AWS)","region":"ap-south-1 (Mumbai, India)","cdn":"Vercel Edge Network"}'),
 ('concurrent_users', '{"design":5000,"tested":2000}'),
 ('session_limits', '{"max_sessions":3,"idle_minutes":60}'),
 ('social_share', 'false'),
 ('join_button_lead_minutes', '15'),
 ('inactive_days_threshold', '7');

insert into public.notification_templates(key, subject, body, sms, channels) values
 ('application_submitted','Application received – {{tracking_id}}','Dear {{name}}, your application for {{program}} has been received. Track it with ID {{tracking_id}}.','SSU: Application {{tracking_id}} received for {{program}}.','{dashboard,email,sms}'),
 ('application_status','Application update – {{status}}','Dear {{name}}, your application {{tracking_id}} is now {{status}}. {{remark}}','SSU: Application {{tracking_id}} is now {{status}}.','{dashboard,email,sms}'),
 ('fee_due','Fee due – {{amount}}','Dear {{name}}, a fee of ₹{{amount}} is due by {{due}}. Pay from your dashboard.','SSU: Fee ₹{{amount}} due by {{due}}.','{dashboard,email,sms}'),
 ('fee_paid','Payment received – receipt {{receipt}}','Dear {{name}}, we received ₹{{amount}}. Receipt {{receipt}} is available on your dashboard.','SSU: Payment ₹{{amount}} received. Receipt {{receipt}}.','{dashboard,email,sms}'),
 ('welcome','Welcome to SSU Online – {{enrolment_id}}','Dear {{name}}, welcome! Your enrolment ID is {{enrolment_id}}. Sign in with your {{email}} Google account.','SSU: Welcome! Enrolment ID {{enrolment_id}}.','{dashboard,email,sms}'),
 ('class_reminder','Live class in {{when}} – {{subject}}','{{subject}} starts at {{time}}. Join from your dashboard.','SSU: {{subject}} live class at {{time}}.','{dashboard,email,sms,push}'),
 ('deadline_reminder','Due soon – {{title}}','{{title}} is due {{due}}.','SSU: {{title}} due {{due}}.','{dashboard,email,push}'),
 ('result_published','Results published – Semester {{semester}}','Your semester {{semester}} results are published. SGPA {{sgpa}}.','SSU: Sem {{semester}} results published.','{dashboard,email,sms}'),
 ('exam_registered','Exam registered – {{exam}}','Hall ticket {{hall_ticket}} generated for {{exam}}.','SSU: Hall ticket {{hall_ticket}} ready.','{dashboard,email}'),
 ('mentor_assigned','Your mentor – {{mentor}}','{{mentor}} is your mentor. Reach them at {{contact}}.','SSU: Mentor {{mentor}} assigned.','{dashboard,email}'),
 ('certificate_issued','Certificate issued','Your {{type}} certificate is ready. Verify at {{url}}.','SSU: {{type}} certificate issued.','{dashboard,email,sms}'),
 ('reupload_requested','Document re-upload requested','Please re-upload {{document}}: {{remark}}','SSU: Re-upload {{document}}.','{dashboard,email,sms}');
