# Supabase Edge Functions (jobs + webhooks)

All functions are Deno (`Deno.serve`) and share the job logic in `_shared/jobs/`, which is a **generated copy** of
`apps/web/src/lib/jobs/` (synced by `scripts/deploy-functions.mjs`; edit the source in `apps/web`). The same logic also
runs inside Next.js through `/api/cron/<job>` so the platform works on Vercel alone if Edge Functions are not deployed.

| Function | Kind | Auth | Purpose |
| --- | --- | --- | --- |
| `jobs-create-meetings` | job | `x-job-secret` | Teams meeting (Graph or mock) for every session in the next 7 days without `join_url`; faculty is co-organiser |
| `jobs-reminders` | job | `x-job-secret` | 24h + 15min live-class reminders, 24h assignment and exam reminders (de-duplicated) |
| `jobs-sync-attendance` | job | `x-job-secret` | Attendance report (Graph or mock 70-95% present) for ended sessions, sets `attendance_synced_at` + `recording_url` |
| `jobs-dropout-risk` | job | `x-job-secret` | `dropout_risk()` for active students; mentor alert for `high` (once/week); snapshot in `platform_settings.risk_snapshot` |
| `jobs-retention-purge` | job | `x-job-secret` | `purge_expired_data()` + audit row |
| `jobs-results` | job | `x-job-secret` | `{batch_semester_id, publish, promote?}` -> `process_results` (+ `run_promotion`, result notifications) |
| `notify-dispatch` | internal | `x-job-secret` / service role | `{user_id, template_key, vars, channels?, link?}` -> render template, insert notification, send email/SMS |
| `payments-webhook` | webhook | HMAC `x-razorpay-signature` | capture payment, pay invoice, receipt no., `fee_paid` notification, FEE_PAID -> enrolment for application fees |
| `proctoring-webhook` | webhook | HMAC `x-proctoring-signature` | append `{type, severity, at}` flags to `proctoring_sessions` and `exam_attempts` |
| `turnitin-webhook` | webhook | HMAC `x-turnitin-signature` | `{submissionId, similarityScore, reportUrl}` -> `submissions` |

Job functions are deployed **with** gateway JWT verification (send `Authorization: Bearer <anon/service JWT>` plus
`x-job-secret`); webhooks are deployed with `--no-verify-jwt` and verify their HMAC signature instead
(`HMAC-SHA256(raw body, secret)` hex; secret defaults to `mock` so the mock checkout and vendor sandboxes work).

## Deploy

```bash
# root .env needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF
node scripts/deploy-functions.mjs                 # sync shared code, deploy all, set secrets, print URLs
node scripts/deploy-functions.mjs --only jobs-reminders
node scripts/deploy-functions.mjs --sync-only     # just refresh _shared/jobs from apps/web/src/lib/jobs
```

The script sets these project secrets: `JOB_SECRET` (generated into `.env` if missing), `RAZORPAY_WEBHOOK_SECRET`,
`PROCTORING_WEBHOOK_SECRET`, `TURNITIN_WEBHOOK_SECRET` (default `mock`), `APP_URL`, and any `MS_*` / `RESEND_*` / `MSG91_*`
values present in `.env`. `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are injected by the platform.

Manual equivalent:

```bash
pnpm exec supabase functions deploy jobs-reminders --project-ref $SUPABASE_PROJECT_REF --use-api --import-map supabase/functions/import_map.json
pnpm exec supabase functions deploy payments-webhook --project-ref $SUPABASE_PROJECT_REF --use-api --import-map supabase/functions/import_map.json --no-verify-jwt
pnpm exec supabase secrets set --project-ref $SUPABASE_PROJECT_REF JOB_SECRET=... RAZORPAY_WEBHOOK_SECRET=mock
```

## Invoke

```bash
BASE=https://$SUPABASE_PROJECT_REF.supabase.co/functions/v1
curl -X POST $BASE/jobs-reminders -H "x-job-secret: $JOB_SECRET" -H "Authorization: Bearer $SUPABASE_ANON_JWT"
curl -X POST $BASE/jobs-results -H "x-job-secret: $JOB_SECRET" -H "Authorization: Bearer $SUPABASE_ANON_JWT" \
     -H "content-type: application/json" -d '{"batch_semester_id":"<uuid>","publish":true}'

BODY='{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_123","order_id":"order_mock_1","amount":2500000,"status":"captured"}}}}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac mock | sed 's/^.* //')
curl -X POST $BASE/payments-webhook -H "content-type: application/json" -H "x-razorpay-signature: $SIG" -d "$BODY"
```

## Schedule

Times are IST; cron runs in UTC (IST = UTC+5:30), both are given.

| Job | IST | UTC cron |
| --- | --- | --- |
| jobs-create-meetings | daily 02:00 | `30 20 * * *` |
| jobs-reminders | every 5 min | `*/5 * * * *` |
| jobs-sync-attendance | hourly | `0 * * * *` |
| jobs-dropout-risk | Monday 03:00 | `30 21 * * 0` |
| jobs-retention-purge | daily 04:00 | `30 22 * * *` |

### Option A - pg_cron + pg_net (Supabase Dashboard -> SQL editor)

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- store secrets once (Vault) so they are not in the cron command text
select vault.create_secret('<JOB_SECRET>', 'job_secret');
select vault.create_secret('<SUPABASE_ANON_OR_SERVICE_JWT>', 'functions_jwt');

create or replace function lms.call_job(fn text, body jsonb default '{}'::jsonb) returns bigint language sql as $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/' || fn,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-job-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'job_secret'),
      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'functions_jwt')),
    body := body, timeout_milliseconds := 120000);
$$;

select cron.schedule('ssu-create-meetings', '30 20 * * *', $$select lms.call_job('jobs-create-meetings')$$);
select cron.schedule('ssu-reminders',       '*/5 * * * *', $$select lms.call_job('jobs-reminders')$$);
select cron.schedule('ssu-sync-attendance', '0 * * * *',   $$select lms.call_job('jobs-sync-attendance')$$);
select cron.schedule('ssu-dropout-risk',    '30 21 * * 0', $$select lms.call_job('jobs-dropout-risk')$$);
select cron.schedule('ssu-retention-purge', '30 22 * * *', $$select lms.call_job('jobs-retention-purge')$$);
-- inspect: select * from cron.job; select * from cron.job_run_details order by start_time desc limit 20;
```

### Option B - Supabase Dashboard "Cron" (Integrations -> Cron -> Schedule a function)

Pick the Edge Function, paste the UTC expression from the table, add headers `x-job-secret` and `Authorization`.

### Option C - Vercel cron (no Edge Functions needed)

`apps/web/vercel.json` already schedules `/api/cron/<job>` with the same expressions; Vercel sends
`Authorization: Bearer $CRON_SECRET`. The Next.js route runs the identical job code with `@ssu/adapters`.

## Local development

```bash
supabase start && supabase functions serve --env-file .env --import-map supabase/functions/import_map.json
curl -X POST http://127.0.0.1:54321/functions/v1/jobs-reminders -H "x-job-secret: $JOB_SECRET"
```
