-- SSU ODL LMS — 0005: storage buckets + policies
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('content', 'content', false, 524288000, null),               -- course files (private, signed URLs)
  ('application-docs', 'application-docs', false, 10485760, null),
  ('submissions', 'submissions', false, 52428800, null),
  ('certificates', 'certificates', false, 10485760, array['application/pdf']),
  ('receipts', 'receipts', false, 5242880, array['application/pdf']),
  ('exam-media', 'exam-media', false, 52428800, null),          -- identity photos, scratchpad PNGs, uploads
  ('avatars', 'avatars', true, 2097152, array['image/png','image/jpeg','image/webp']),
  ('compliance', 'compliance', false, 52428800, null),
  ('public-assets', 'public-assets', true, 10485760, null)
on conflict (id) do nothing;

-- Staff can manage content; students read via signed URLs generated server-side.
create policy "staff manage content" on storage.objects for all to authenticated
  using (bucket_id = 'content' and lms.is_staff()) with check (bucket_id = 'content' and lms.is_staff());
create policy "students read content" on storage.objects for select to authenticated
  using (bucket_id = 'content');

create policy "own submissions" on storage.objects for all to authenticated
  using (bucket_id = 'submissions' and (owner = auth.uid() or lms.is_staff()))
  with check (bucket_id = 'submissions' and owner = auth.uid());

create policy "own exam media" on storage.objects for all to authenticated
  using (bucket_id = 'exam-media' and (owner = auth.uid() or lms.is_staff()))
  with check (bucket_id = 'exam-media' and owner = auth.uid());

create policy "own certificates read" on storage.objects for select to authenticated
  using (bucket_id in ('certificates','receipts') and (owner = auth.uid() or lms.is_staff() or (storage.foldername(name))[1] = auth.uid()::text));

create policy "avatars public read" on storage.objects for select to anon, authenticated using (bucket_id in ('avatars','public-assets'));
create policy "avatars own write" on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and owner = auth.uid());
create policy "avatars own update" on storage.objects for update to authenticated using (bucket_id = 'avatars' and owner = auth.uid());

create policy "compliance staff" on storage.objects for all to authenticated
  using (bucket_id = 'compliance' and lms.is_staff()) with check (bucket_id = 'compliance' and lms.is_admin());

create policy "application docs own" on storage.objects for all to authenticated
  using (bucket_id = 'application-docs' and (owner = auth.uid() or lms.is_staff()))
  with check (bucket_id = 'application-docs' and owner = auth.uid());
