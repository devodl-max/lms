-- Stage 11 (v2): certificate lifecycle.
-- * Issuing twice (or a double-click) created two valid certificates of the same kind with different QR tokens.
-- * There was no revoke / reissue (name correction, malpractice), although `valid` existed.
-- * verify_certificate() still disclosed the holder's name and programme for a revoked certificate.

alter table public.certificates add column if not exists revoked_at timestamptz;
alter table public.certificates add column if not exists revoked_reason text;
alter table public.certificates add column if not exists replaced_by uuid references public.certificates(id);

-- At most one valid certificate of each kind per enrolment.
create unique index if not exists certificates_one_valid_per_kind on public.certificates (enrolment_id, type) where valid;

create or replace function public.verify_certificate(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when c.id is null then jsonb_build_object('valid', false)
    -- Revoked: say so (and whether a replacement exists) without disclosing personal details.
    when not c.valid then jsonb_build_object('valid', false, 'revoked', true, 'type', c.type, 'revoked_at', c.revoked_at, 'replaced', c.replaced_by is not null)
    else jsonb_build_object('valid', true, 'type', c.type, 'name', p.full_name, 'program', pr.name, 'enrolment_id', e.enrolment_id,
       'issued_at', c.issued_at, 'sha256', c.sha256, 'batch', b.intake_label) end
  from (select p_token as t) x
  left join public.certificates c on c.qr_token = x.t
  left join public.enrolments e on e.id = c.enrolment_id
  left join public.profiles p on p.id = e.student_id
  left join public.programs pr on pr.id = e.program_id
  left join public.batches b on b.id = e.batch_id;
$$;
