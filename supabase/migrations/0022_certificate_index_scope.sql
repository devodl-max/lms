-- Stage 11 (v2): one valid certificate per kind applies to provisional and degree certificates only;
-- marksheets are one per semester and share the table.
drop index if exists public.certificates_one_valid_per_kind;
create unique index certificates_one_valid_per_kind on public.certificates (enrolment_id, type) where valid and type in ('provisional', 'degree');
