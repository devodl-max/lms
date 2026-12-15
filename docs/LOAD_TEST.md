# Load Testing Guide

This document explains how to run the k6 load test for the SSU Online & Distance Learning Platform, what the scenarios exercise, the thresholds that define pass/fail, and the template used to record results in `docs/policies/load-and-stress-test-report.md`.

## 1. Prerequisites

- Install k6: `winget install k6` (Windows), `brew install k6` (macOS) or see https://k6.io/docs/get-started/installation/.
- A running target: local (`pnpm dev`, http://localhost:3000), staging (Vercel preview URL) or production during a maintenance window only.
- Seed data loaded (`pnpm db:seed`) so that a demo student, a verifiable certificate token and an exam exist.
- A student session cookie for the dashboard scenario (see section 3).

## 2. Running

```bash
# default: 2,000 VU load profile against http://localhost:3000
pnpm load

# against staging with a session cookie and a known certificate token
BASE_URL=https://ssu-odl-staging.vercel.app \
STUDENT_COOKIE="sb-xxxx-auth-token=..." \
VERIFY_TOKEN=abc123 \
pnpm load

# smoke run (10 VUs, 1 minute) to validate the script
PROFILE=smoke pnpm load

# stress run: keeps ramping to 5,000 VUs until thresholds break
PROFILE=stress pnpm load

# write a JSON summary for the report
pnpm load -- --summary-export=load/results/$(date +%Y%m%d)-summary.json
```

`pnpm load` runs `k6 run load/student-journey.js`. Environment variables are read with `__ENV` inside the script.

## 3. Obtaining a session cookie

1. Sign in as the seeded demo student in a browser.
2. Open developer tools → Application → Cookies and copy the Supabase auth cookie(s) (names begin with `sb-`).
3. Export them as `STUDENT_COOKIE="name=value; name2=value2"`. The cookie expires after the session lifetime; refresh it before long runs.
4. For large runs, create a pool of 20–50 demo student sessions and pass them comma-separated in `STUDENT_COOKIES`; the script rotates through them so that per-user rate limits are not hit.

Without a cookie, the dashboard step is skipped and the run exercises only public pages.

## 4. Scenarios

| Step | Request | Represents | Tags |
|---|---|---|---|
| 1 | `GET /` | Public landing page (static, CDN) | `page:home` |
| 2 | `GET /login` | Login page with CAPTCHA widget | `page:login` |
| 3 | `GET /api/health` | Database and storage round-trip | `page:health` |
| 4 | `GET /help` | Help page rendered from `help_articles` | `page:help` |
| 5 | `GET /verify/<token>` | Public certificate verification (`verify_certificate` RPC) | `page:verify` |
| 6 | `GET /student` (cookie) | Student dashboard (`student_dashboard` RPC) | `page:dashboard` |
| 7 | `GET /student/subjects` (cookie) | Subject list with progress | `page:subjects` |

Think time of 1–3 seconds between steps simulates real browsing. Each iteration is one "student journey".

## 5. Profiles and stages

| Profile | Stages | Use |
|---|---|---|
| `smoke` | 10 VUs for 1 min | Verify script and environment |
| `load` (default) | 0→500 over 2 min, 500→2,000 over 5 min, hold 2,000 for 10 min, →0 over 2 min | Validates the tested capacity figure (2,000 concurrent) |
| `stress` | 0→2,000 over 5 min, 2,000→5,000 over 10 min, hold 5,000 for 5 min, →0 over 2 min | Finds the breaking point; validates the 5,000 design target |

## 6. Thresholds

| Metric | Threshold | Rationale |
|---|---|---|
| `http_req_duration` p(95) | < 800 ms | Acceptable on 4G mobile in India |
| `http_req_failed` rate | < 1 percent | SLA error budget |
| `http_req_duration{page:health}` p(99) | < 500 ms | Health endpoint must stay fast for monitors |
| `checks` rate | > 99 percent | Pages return expected status and content |

If any threshold fails, k6 exits non-zero and the run is recorded as **Fail**.

## 7. What to watch during a run

- Supabase dashboard: CPU, memory, pooled connections (limit 200 on Pro), slow queries.
- Vercel: function duration p95, cold starts, 5xx count.
- Bunny CDN: not exercised (video playback is client-to-CDN); covered separately by the video health job.
- Rate limiting: public endpoints are rate-limited per IP; run from several source IPs or whitelist the load-generator IP on staging.

## 8. Results template

Copy into `docs/policies/load-and-stress-test-report.md` section 4 after each run.

```
Run date:        YYYY-MM-DD
Environment:     staging | production-maintenance
Build / commit:  <git sha>
Profile:         load | stress
Peak VUs:
Iterations:
Requests total:
http_req_duration p50 / p95 / p99 (ms):
http_req_failed rate:
checks rate:
Per page p95 (ms): home= login= health= help= verify= dashboard= subjects=
Supabase CPU peak / connections peak:
Vercel function p95 / cold starts:
Thresholds:      PASS | FAIL (which)
Breaking point (stress only): <VUs at first threshold breach>
Bottleneck:
Actions:
Executed by / reviewed by:
```

## 9. Interpreting and acting

- p95 rising on `dashboard` first usually indicates database CPU or a missing index; check the slow-query log and `EXPLAIN` the `student_dashboard` RPC.
- Rising `http_req_failed` with 429 responses indicates rate limiting of the load generator, not platform failure; adjust the whitelist.
- Rising 5xx on all pages indicates connection-pool exhaustion; confirm PgBouncer transaction mode and reduce connection usage per request.
- Record actions in the *Continuous Improvement Plan* log and update `platform_settings.concurrent_users.tested` only from a signed-off report.

## Results — v2 review baseline (6 Oct 2026)

**Setup.** Production build (`next start`) on the review laptop (4 cores, 3.6 GB RAM, Windows), database Supabase `ap-south-1` over the internet (about 80 ms per round trip warm, up to 380 ms cold). k6 v0.54 with profile `local`: 50 → 100 virtual users over 4 minutes, one learner session, a real certificate token.

| Metric | Result | Production target | Verdict |
|---|---|---|---|
| Requests | 5,495 (21.4/s), 785 journeys | — | — |
| Failed requests | **0 %** | < 1 % | pass |
| Checks | **100 %** | > 99 % | pass |
| All requests, median / p95 | 141 ms / 2,373 ms | p95 < 800 ms | see note |
| Student dashboard, median / p95 | 1,741 ms / 3,360 ms | — | see note |
| `/api/health`, p95 / max | 393 ms / 755 ms | p99 < 500 ms | see note |

**Note.** At 100 concurrent learners the system did not error once. Latency is dominated by one laptop serving every request plus about 8–10 sequential database round trips per signed-in page across the internet to Mumbai. In production the app runs in Vercel `bom1`, next to the database, where each round trip is a few milliseconds. **Rerun this test on the bom1 staging deployment (`PROFILE=load`, 2,000 users) to certify the p95 < 800 ms target**, and record it in `docs/policies/load-and-stress-test-report.md`.

**Single-user response times** (`node tests/smoke/perf.mjs`, median of 5):
- public pages: 17–50 ms
- learner pages: 0.8–1.9 s
- faculty: 1.3–1.7 s
- admin: 0.5–1.5 s

**Concurrency stress on the exam engine** (Stage 9, database level):
- 60 simultaneous proctoring flags, none lost
- 200 autosaves in 3.2 s
- 12 racing submit and terminate calls, exactly one winner
- 40 simultaneous hall-ticket and enrolment-ID requests, all unique

Raw k6 summary: `load/results/20261006-local-summary.json`.
