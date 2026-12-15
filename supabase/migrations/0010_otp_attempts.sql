-- SSU ODL LMS — 0010: OTP brute-force protection (Stage 1 review).
-- A 6-digit code allowed unlimited guesses; codes now lock after 5 wrong attempts.
alter table public.otp_codes add column if not exists attempts int not null default 0;
create index if not exists otp_codes_target_idx on public.otp_codes(target, purpose, created_at desc);
