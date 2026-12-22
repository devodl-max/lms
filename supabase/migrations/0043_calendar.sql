-- LMS task list 22/30: quizzes can carry a due date (shown on calendars); fixed-date public holidays for all programmes.
alter table public.quizzes add column if not exists due_at timestamptz;

insert into public.academic_calendar (title, event_type, date)
select v.title, 'holiday', v.d::date
from (values
  ('Christmas', '2026-12-25'), ('New Year''s Day', '2027-01-01'), ('Republic Day', '2027-01-26'),
  ('Utkala Dibasa (Odisha Day)', '2027-04-01'), ('Dr. B. R. Ambedkar Jayanti', '2027-04-14'), ('May Day', '2027-05-01'),
  ('Independence Day', '2027-08-15'), ('Gandhi Jayanti', '2027-10-02'), ('Christmas', '2027-12-25')
) as v(title, d)
where not exists (select 1 from public.academic_calendar c where c.date = v.d::date and c.event_type = 'holiday' and c.program_id is null and c.batch_id is null);
