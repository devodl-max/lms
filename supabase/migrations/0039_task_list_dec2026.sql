-- LMS task list (December 2026): quiz types, admin-enabled exams, private doubt threads,
-- no-download policy, transcripts/subtitles, and notification templates for doubts and mentor messages.

-- 1. Quiz types. Only an end-of-chapter quiz gates the next chapter; video checkpoints, term quizzes and
--    practice quizzes never do.
alter table public.quizzes add column if not exists quiz_type text not null default 'chapter_end'
  check (quiz_type in ('chapter_end', 'video_checkpoint', 'term', 'practice'));
update public.quizzes set quiz_type = 'video_checkpoint' where is_embedded_in_video;
update public.quizzes set quiz_type = 'term' where not is_embedded_in_video and chapter_id is null;

create or replace function public.chapter_unlocked(p_chapter_id uuid, p_student_id uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare ch record; sid uuid; passed boolean; rule text;
begin
  sid := case when p_student_id is not null and p_student_id <> auth.uid() and not lms.is_staff() and auth.role() <> 'service_role'
              then auth.uid() else coalesce(p_student_id, auth.uid()) end;
  select * into ch from public.chapters where id = p_chapter_id;
  if not found then return false; end if;
  if ch.prerequisite_chapter_id is null then return true; end if;
  if exists (select 1 from public.chapter_unlocks where chapter_id = p_chapter_id and student_id = sid) then return true; end if;
  rule := coalesce(ch.unlock_rule->>'type', 'prev_quiz_passed');
  if rule = 'none' then return true; end if;
  if rule = 'prev_quiz_passed' then
    select bool_or(coalesce(qa.passed, false)) into passed from public.quizzes q
      left join public.quiz_attempts qa on qa.quiz_id = q.id and qa.student_id = sid
     where q.chapter_id = ch.prerequisite_chapter_id and q.published and q.quiz_type = 'chapter_end';
    if passed is not null then return passed; end if;
    rule := 'prev_content_completed'; -- no end-of-chapter quiz yet: fall through to content completion
  end if;
  if rule = 'prev_content_completed' then
    return not exists (select 1 from public.content_items ci
      where ci.chapter_id = ch.prerequisite_chapter_id and ci.published_at is not null and ci.deleted_at is null
        and not exists (select 1 from public.content_progress cp where cp.content_item_id = ci.id and cp.student_id = sid and cp.completed));
  end if;
  return true;
end $$;

-- 2. Exams open only after an admin enables them. Exams that already exist stay enabled so ongoing
--    schedules keep working; every exam created from now on starts disabled.
alter table public.exams add column if not exists enabled boolean not null default false;
alter table public.exams add column if not exists enabled_at timestamptz;
alter table public.exams add column if not exists enabled_by uuid references public.profiles(id);
update public.exams set enabled = true, enabled_at = coalesce(enabled_at, now()) where not enabled and created_at < now();

-- 3. Private doubt threads: room doubt:<content_item_id>:<student_id>. The learner reads their own thread;
--    staff (faculty, admin) read all through lms.is_staff().
drop policy if exists chat_read on public.chat_messages;
create policy chat_read on public.chat_messages for select to authenticated
  using (lms.is_staff() or sender_id = auth.uid()
    or room like 'dm:%' || auth.uid()::text || '%'
    or (room like 'doubt:%' and room like '%:' || auth.uid()::text)
    or (room like 'group:%' and substr(room, 7) in (select g::text from lms.my_group_ids() g))
    or (room like 'content:%' and substr(room, 9) in (select ci.id::text from public.content_items ci))
    or (room like 'mentor:%' and substr(room, 8) in (select ma.mentor_id::text from public.mentor_assignments ma where ma.student_id = auth.uid())));

-- Read receipts for faculty doubt inbox and mentor inbox (last time a user opened a room).
create table if not exists public.chat_reads (
  room text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (room, user_id)
);
alter table public.chat_reads enable row level security;
drop policy if exists chat_reads_own on public.chat_reads;
create policy chat_reads_own on public.chat_reads for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 4. No-download policy: learning material is view-only in the portal.
update public.content_items set is_downloadable = false where is_downloadable;
alter table public.content_items alter column is_downloadable set default false;

-- 5. Transcripts and subtitles for videos (filled once per video by the transcription job).
alter table public.content_items add column if not exists subtitles_vtt text;
alter table public.content_items add column if not exists transcript_status text
  check (transcript_status in ('pending', 'done', 'failed', 'skipped'));
alter table public.content_items add column if not exists transcript_error text;
alter table public.content_items add column if not exists transcribed_at timestamptz;

-- 6. Notification templates.
insert into public.notification_templates(key, subject, body, sms, channels) values
 ('doubt_received', 'New doubt from {{student}} – {{subject}}',
  E'{{student}} ({{batch}}) asked a doubt in {{subject}}, chapter "{{chapter}}", video "{{video}}":\n\n"{{message}}"\n\nReply from Doubts in your faculty workspace.',
  null, '{dashboard,email}'),
 ('doubt_answered', 'Your faculty replied – {{subject}}',
  E'Dear {{name}}, {{faculty}} replied to your doubt in {{subject}}, chapter "{{chapter}}":\n\n"{{message}}"\n\nOpen the chapter to continue the conversation.',
  null, '{dashboard,email}'),
 ('mentor_message', 'New message from {{sender}}',
  E'{{sender}} sent you a message:\n\n"{{message}}"\n\nReply from Messages in your workspace.',
  null, '{dashboard,email}')
on conflict (key) do update set subject = excluded.subject, body = excluded.body, channels = excluded.channels;
