-- SSU ODL LMS — 0011: one receipt-number series (Stage 3 review).
-- v1 had four generators (two count-based, so concurrent payments could collide). Receipts now come
-- from a single sequence: SSU/RCPT/<year>/<6-digit serial>, and receipt numbers are unique.
create sequence if not exists lms.receipt_seq;

create or replace function public.next_receipt_no() returns text
language sql volatile security definer set search_path = public as $$
  select 'SSU/RCPT/' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '/' || lpad(nextval('lms.receipt_seq')::text, 6, '0');
$$;
revoke all on function public.next_receipt_no() from public, anon, authenticated;
grant execute on function public.next_receipt_no() to service_role;
grant usage on sequence lms.receipt_seq to service_role;

create unique index if not exists payments_receipt_no_key on public.payments(receipt_no) where receipt_no is not null;

-- Refund processing is claimed atomically ('processing') so a gateway refund can never be sent twice.
comment on column public.refunds.status is 'requested | approved | processing | processed | rejected';
