-- Stage 15 (v2): learner-controlled email / SMS for non-essential messages (DPDP: purpose-limited contact).
-- Essential messages (fees, exams, results, class changes, certificates, account security) are always delivered;
-- the list lives in lib/jobs/notify-core.ts (ESSENTIAL_TEMPLATES).
alter table public.profiles add column if not exists notification_prefs jsonb not null default '{"email": true, "sms": true}'::jsonb;
