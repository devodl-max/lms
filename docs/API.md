# SSU ODL LMS - Integration API

Base URL: `https://<app-host>` (Next.js, Node runtime). Machine spec: [`docs/openapi.yaml`](./openapi.yaml).
Background jobs and vendor webhooks also exist as Supabase Edge Functions (`https://<project-ref>.supabase.co/functions/v1/<name>`,
see [`supabase/functions/README.md`](../supabase/functions/README.md)); the Next.js routes below mirror them so the platform runs on Vercel alone.

## Authentication

| Surface | Auth | Notes |
| --- | --- | --- |
| `/api/v1/*` | `Authorization: Bearer ssu_<key>` | API keys in `api_keys` (sha256 hash + scopes). Issue: `node scripts/create-api-key.mjs --name "ERP" --scopes erp:read,erp:write` |
| `/api/v1/certificates/verify/{token}` | none | public QR verification |
| `/api/webhooks/*` | HMAC-SHA256 signature header | secret per vendor, default `mock` |
| `/api/cron/{job}` | `Authorization: Bearer <CRON_SECRET>` or `x-job-secret: <JOB_SECRET>` | what Vercel cron sends |
| `/api/health`, `/api/status` | none | uptime monitors |

### Scopes

| Scope | Grants |
| --- | --- |
| `erp:read` | `GET /api/v1/students`, `GET /api/v1/students/{id}`, `GET /api/v1/fees` |
| `erp:write` | `POST /api/v1/students/import` |
| `exam:read` | `GET /api/v1/results`, `GET /api/v1/exams/schedule` |
| `exam:write` | `POST /api/v1/results` |
| `proctoring:webhook` | `POST /api/v1/proctoring/events` |
| `turnitin:webhook` | `POST /api/v1/turnitin/reports` |
| `admin:*` / `<resource>:*` | everything / every action on a resource |

Errors are JSON: `{"error": {"code": "unauthenticated|forbidden|bad_request|not_found|internal", "message": "...", "details"?: ...}}`
with HTTP 401 / 403 / 400 / 404 / 500. List endpoints paginate with `?page=1&limit=25` and return
`{data: [...], page, limit, total, pages}`.

```bash
export API=https://odl.srisriuniversity.edu.in
export KEY=ssu_...   # from scripts/create-api-key.mjs
```

## Students (ERP)

### `GET /api/v1/students` - scope `erp:read`

Filters: `program` (code `MBA` or uuid), `batch` (intake label `Jul-2026` or uuid), `status` (comma list of
`ENROLLED,ACTIVE,EXAM_REGISTERED,RESULT_DECLARED,PROMOTED,BACKLOG,DEGREE_ELIGIBLE,GRADUATED,ALUMNI,SUSPENDED,WITHDRAWN`),
`q` (name/email search), `page`, `limit` (max 200).

```bash
curl "$API/api/v1/students?program=MBA&batch=Jul-2026&status=ACTIVE&page=1&limit=50" -H "Authorization: Bearer $KEY"
```

```json
{
  "data": [{
    "id": "7b4d...", "enrolment_id": "SSU/OL/MBA/2026/0001", "status": "ACTIVE", "current_semester": 1,
    "credits_earned": 0, "cgpa": null, "workspace_email": "amit.2026@srisriuniversity.edu.in", "created_at": "2026-07-01T04:00:00Z",
    "student": { "id": "...", "full_name": "Amit Kumar", "email": "amit@example.com", "mobile": "98xxxxxxxx", "gender": "M", "category": "GEN", "dob": "2001-05-10" },
    "program": { "code": "MBA", "name": "Master of Business Administration" },
    "batch": { "intake_label": "Jul-2026", "start_date": "2026-07-01" }
  }],
  "page": 1, "limit": 50, "total": 412, "pages": 9
}
```

### `GET /api/v1/students/{enrolmentId}` - scope `erp:read`

`enrolmentId` is the printed enrolment number (URL-encode the slashes) or the enrolment uuid. Includes status history,
semester results and invoices.

```bash
curl "$API/api/v1/students/SSU%2FOL%2FMBA%2F2026%2F0001" -H "Authorization: Bearer $KEY"
```

### `POST /api/v1/students/import` - scope `erp:write`

JSON array (max 500) of students already admitted in the ERP. For each row: auth user is found/created, an application is
created in `SHORTLISTED`, moved to `FEE_PAID` and enrolled through `enrol_from_application` (enrolment id, mentor,
batch group, welcome notification). Idempotent per student/program/batch.

| Field | Type | Notes |
| --- | --- | --- |
| `full_name` | string | required |
| `email` | string | required, unique per student |
| `mobile` | string | optional |
| `program` | string | code (`MBA`) or uuid |
| `batch` | string | intake label (`Jul-2026`) or uuid |
| `dob`, `gender`, `category` | string | optional |
| `external_id` | string | ERP student id, stored on the application |
| `fee_paid` | boolean | default `true`; `false` leaves the application in SHORTLISTED |
| `notify` | boolean | default `true` - send the `welcome` notification |

```bash
curl -X POST "$API/api/v1/students/import" -H "Authorization: Bearer $KEY" -H "content-type: application/json" -d '[
  {"full_name":"Amit Kumar","email":"amit@example.com","mobile":"9800000001","program":"MBA","batch":"Jul-2026","dob":"2001-05-10","gender":"M","external_id":"ERP-1001"},
  {"full_name":"Priya Das","email":"priya@example.com","program":"MCA","batch":"Jul-2026"}
]'
```

```json
{ "summary": { "total": 2, "enrolled": 2, "exists": 0, "errors": 0 },
  "results": [ { "index": 0, "email": "amit@example.com", "ok": true, "status": "enrolled", "enrolment_id": "SSU/OL/MBA/2026/0413", "enrolment_uuid": "...", "application_id": "...", "user_id": "..." } ] }
```

## Fees (ERP)

### `GET /api/v1/fees` - scope `erp:read`

Filters: `status` (`due,paid,overdue,cancelled,refunded`), `enrolment_id`, `student` (uuid), `from`, `to` (created date), `page`, `limit` (max 500).
Returns invoices with nested `payments` (gateway ids, receipt numbers) and `page_totals` per status.

```bash
curl "$API/api/v1/fees?status=paid&from=2026-07-01&to=2026-07-31" -H "Authorization: Bearer $KEY"
```

## Results (exam cell)

### `GET /api/v1/results?batch_semester_id=<uuid>` - scope `exam:read`

Optional `enrolment_id`, `published=true|false`, `page`, `limit` (max 1000). Returns subject-wise `results` plus
`semester_results` (SGPA, backlogs, outcome) and the batch-semester header.

```bash
curl "$API/api/v1/results?batch_semester_id=4f1c...&published=true" -H "Authorization: Bearer $KEY"
```

### `POST /api/v1/results` - scope `exam:write`

External (term-end) marks. When the student has an exam attempt for the subject the mark is stored as a moderated
`evaluation`; otherwise it is upserted into `results.external_marks` (grade computed with the program grading scheme).
`process: true` re-runs `process_results` (unpublished) afterwards. Publishing is done by an admin (or `POST /api/cron/results`).

```bash
curl -X POST "$API/api/v1/results" -H "Authorization: Bearer $KEY" -H "content-type: application/json" -d '{
  "batch_semester_id": "4f1c...",
  "process": true,
  "marks": [
    {"enrolment_id": "SSU/OL/MBA/2026/0001", "subject_code": "MBA101", "external_marks": 56, "evaluator_ref": "EV-22"},
    {"enrolment_id": "SSU/OL/MBA/2026/0002", "subject_code": "MBA101", "external_marks": 41}
  ]}'
```

### `GET /api/v1/exams/schedule` - scope `exam:read`

Filters: `batch_semester_id`, `type` (`term_end|backlog|supplementary`), `from`, `to` (ISO), `page`, `limit`.
Each exam includes subject, schedule (registration window), batch/program, semester number and registration count.

## Vendor callbacks (API-key variants)

### `POST /api/v1/proctoring/events` - scope `proctoring:webhook`

Body: one event or an array / `{events: [...]}`. Appends to `proctoring_sessions.flags` and `exam_attempts.flags`.

```bash
curl -X POST "$API/api/v1/proctoring/events" -H "Authorization: Bearer $KEY" -H "content-type: application/json" \
  -d '{"sessionRef":"proc_8f2a","type":"multiple_faces","severity":"high","at":"2026-11-20T09:14:02Z","note":"2 faces for 6s"}'
```

Types: `tab_switch, multiple_faces, no_face, gaze_away, audio_detected, phone_detected` (free text accepted). Severity: `low|medium|high`.

### `POST /api/v1/turnitin/reports` - scope `turnitin:webhook`

```bash
curl -X POST "$API/api/v1/turnitin/reports" -H "Authorization: Bearer $KEY" -H "content-type: application/json" \
  -d '{"submissionId":"c1a9...","similarityScore":12.5,"reportUrl":"https://turnitin.example/report/abc"}'
```

## Certificates

### `GET /api/v1/certificates/verify/{token}` - public

Token from the QR code on marksheets/certificates. `200` with `valid: true` and holder details, `404` with `valid: false` otherwise.

```bash
curl "$API/api/v1/certificates/verify/3f9a2c1d4e5b6a7f8c9d0e1f2a3b4c5d"
# {"token":"3f9a...","valid":true,"type":"marksheet","name":"Amit Kumar","program":"Master of Business Administration","enrolment_id":"SSU/OL/MBA/2026/0001","issued_at":"...","sha256":"...","batch":"Jul-2026","verified_at":"..."}
```

## Webhooks (signature-authenticated)

All three verify `hex(HMAC-SHA256(raw request body, secret))`; the secret defaults to `mock` when the env var is unset.

| Route | Header | Secret env | Body |
| --- | --- | --- | --- |
| `POST /api/webhooks/payments` | `x-razorpay-signature` | `RAZORPAY_WEBHOOK_SECRET` | Razorpay event (`payload.payment.entity{id, order_id, amount(paise), status}`) |
| `POST /api/webhooks/proctoring` | `x-proctoring-signature` | `PROCTORING_WEBHOOK_SECRET` | `{sessionRef, type, severity, at, note?, meta?}` or array |
| `POST /api/webhooks/turnitin` | `x-turnitin-signature` | `TURNITIN_WEBHOOK_SECRET` | `{submissionId, similarityScore, reportUrl}` or array |

Payments: marks the `payments` row captured (idempotent), invoice `paid`, generates `receipt_no` (`SSU/RCPT/<year>/<id>`),
sends the `fee_paid` notification and, for application fees in `SHORTLISTED`, transitions to `FEE_PAID` and enrols the applicant.

```bash
BODY='{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_123","order_id":"order_mock_1","amount":2500000,"currency":"INR","status":"captured"}}}}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "${RAZORPAY_WEBHOOK_SECRET:-mock}" | sed 's/^.* //')
curl -X POST "$API/api/webhooks/payments" -H "content-type: application/json" -H "x-razorpay-signature: $SIG" -d "$BODY"
# {"ok":true,"status":200,"message":"captured","payment_id":"...","invoice_id":"...","receipt_no":"SSU/RCPT/2026/9A3B7C1D","enrolment_id":"..."}
```

Responses: `401 invalid signature`, `400 invalid JSON`, `404 payment/session/submission not found`, `200` processed, `207` mixed results for arrays.

## Jobs

### `GET|POST /api/cron/{job}`

`job` is one of `create-meetings`, `reminders`, `sync-attendance`, `dropout-risk`, `retention-purge`, `results`.
Scheduled by `apps/web/vercel.json`; the same jobs are deployed as Supabase Edge Functions (`jobs-*`).

```bash
curl "$API/api/cron/reminders" -H "Authorization: Bearer $CRON_SECRET"
curl -X POST "$API/api/cron/results" -H "x-job-secret: $JOB_SECRET" -H "content-type: application/json" \
  -d '{"batch_semester_id":"4f1c...","publish":true,"promote":true}'
# {"job":"results","ok":true,"ms":812,"summary":{"processed":120,"published":true,"promoted":118,"notified":120}}
```

| Job | Schedule (IST) | What it does |
| --- | --- | --- |
| `create-meetings` | daily 02:00 | Teams meetings for sessions in the next 7 days (Graph or mock) |
| `reminders` | every 5 min | 24h/15min class, 24h assignment & exam reminders (de-duplicated) |
| `sync-attendance` | hourly | attendance report -> `attendance` rows, `attendance_synced_at`, `recording_url` |
| `dropout-risk` | Mon 03:00 | `dropout_risk()` per student, mentor alerts, `platform_settings.risk_snapshot` |
| `retention-purge` | daily 04:00 | `purge_expired_data()` |
| `results` | on demand | `process_results` (+ `run_promotion`, notifications) |

### Internal notification fan-out

From app code: `import { notifyUser } from "@/lib/notify"` ->
`await notifyUser({ userId, templateKey: "fee_due", vars: { amount: 25000, due: "15 Aug 2026" }, link: "/student/fees" })`.
From outside the app (service role): `POST https://<ref>.supabase.co/functions/v1/notify-dispatch` with
`x-job-secret` and `{user_id, template_key, vars, channels?, link?}`.

## Health

- `GET /api/health` - DB reachability + adapter modes (200/503).
- `GET /api/status` - component statuses `web, db, storage, auth, adapters, functions` (`operational|degraded|down`), used by `/status`.
