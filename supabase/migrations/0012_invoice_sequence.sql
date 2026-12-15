-- SSU ODL LMS — 0012: one invoice-number series (Stage 3 review); replaces count-based numbering that
-- could collide under concurrency (invoices.invoice_no is unique, so a collision failed the action).
create sequence if not exists lms.invoice_seq;

create or replace function public.next_invoice_no() returns text
language sql volatile security definer set search_path = public as $$
  select 'SSU/INV/' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '/' || lpad(nextval('lms.invoice_seq')::text, 6, '0');
$$;
revoke all on function public.next_invoice_no() from public, anon, authenticated;
grant execute on function public.next_invoice_no() to service_role;
grant usage on sequence lms.invoice_seq to service_role;
