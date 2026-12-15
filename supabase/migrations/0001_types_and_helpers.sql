-- SSU ODL LMS — 0001: extensions, enums, helper schema
set check_function_bodies = off;
create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create schema if not exists lms;
grant usage on schema lms to anon, authenticated, service_role;

-- ---------- Enums ----------
do $$ begin
  create type public.user_role as enum ('super_admin','admin','faculty','mentor','evaluator','proctor','student','applicant');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.application_status as enum ('DRAFT','APPLICANT','VERIFIED','SHORTLISTED','FEE_PAID','ENROLLED','REJECTED','WITHDRAWN');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.student_status as enum ('ENROLLED','ACTIVE','EXAM_REGISTERED','RESULT_DECLARED','PROMOTED','BACKLOG','DEGREE_ELIGIBLE','GRADUATED','ALUMNI','SUSPENDED','WITHDRAWN');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.content_type as enum ('video','pdf','doc','ppt','audio','scorm','xapi','link','reading');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.question_type as enum ('mcq','true_false','match','short','long','file_upload');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.subject_type as enum ('core','elective','project');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.session_provider as enum ('teams','meet','zoom','custom');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.exam_type as enum ('term_end','backlog','supplementary');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.result_status as enum ('pass','fail','absent','pending');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.certificate_type as enum ('marksheet','provisional','degree','id_card','hall_ticket','receipt');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_channel as enum ('dashboard','email','sms','push');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.announcement_scope as enum ('global','program','batch','subject');
exception when duplicate_object then null; end $$;

-- ---------- Helper functions (security definer, used by RLS) ----------
create or replace function lms.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create or replace function lms.current_roles() returns public.user_role[]
language sql stable security definer set search_path = public as $$
  select coalesce((select roles from public.profiles where id = auth.uid()), '{}'::public.user_role[]);
$$;

create or replace function lms.has_role(r public.user_role) returns boolean
language sql stable security definer set search_path = public as $$
  select r = any(lms.current_roles());
$$;

create or replace function lms.has_any_role(rs public.user_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select lms.current_roles() && rs;
$$;

create or replace function lms.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select lms.has_any_role(array['super_admin','admin']::public.user_role[]);
$$;

create or replace function lms.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select lms.has_any_role(array['super_admin','admin','faculty','mentor','evaluator','proctor']::public.user_role[]);
$$;

-- enrolment ids for the current student
create or replace function lms.my_enrolment_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from public.enrolments where student_id = auth.uid();
$$;

create or replace function lms.my_batch_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select batch_id from public.enrolments where student_id = auth.uid();
$$;

create or replace function lms.my_program_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select program_id from public.enrolments where student_id = auth.uid();
$$;

-- subjects visible to the current student (program-level, by current semester or earlier)
create or replace function lms.my_subject_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select s.id from public.subjects s
  join public.enrolments e on e.program_id = s.program_id and e.student_id = auth.uid()
  join public.semesters sem on sem.id = s.semester_id
  where sem.number <= e.current_semester;
$$;

-- subjects taught by the current faculty
create or replace function lms.faculty_subject_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select subject_id from public.subject_faculty where faculty_id = auth.uid();
$$;

-- students mentored by the current mentor
create or replace function lms.mentee_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select student_id from public.mentor_assignments where mentor_id = auth.uid() and active;
$$;

create or replace function lms.gen_tracking_id() returns text language sql volatile as $$
  select 'SSU-' || to_char(now(),'YY') || '-' || upper(substr(encode(gen_random_bytes(5),'hex'),1,8));
$$;
