-- Live classes can be scheduled against a chapter (from the chapter's content manager, by faculty or the OL Cell).
-- Students see them on the chapter page as well as in Live Classes; read access stays subject-based (unchanged RLS).
alter table public.sessions add column if not exists chapter_id uuid references public.chapters(id) on delete set null;
create index if not exists sessions_chapter_idx on public.sessions (chapter_id) where chapter_id is not null;
