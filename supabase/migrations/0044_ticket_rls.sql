-- Helpcenter (item 24): learners may read and raise their own tickets but no longer edit them directly
-- (status, replies and assignment change only through the server, which checks who may do what).
drop policy if exists support_tickets_own on public.support_tickets;
drop policy if exists support_tickets_own_read on public.support_tickets;
drop policy if exists support_tickets_own_insert on public.support_tickets;
create policy support_tickets_own_read on public.support_tickets for select to authenticated using (user_id = auth.uid() or assigned_to = auth.uid());
create policy support_tickets_own_insert on public.support_tickets for insert to authenticated with check (user_id = auth.uid());
