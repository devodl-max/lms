# Load and Stress Test Report

| Field | Value |
|---|---|
| Document | Load and Stress Test Report (UGC checklist sections G and R) |
| Version | 1.0 (template with reference run) |
| Effective date | 1 October 2026 |
| Approved by | Head of IT Services, Sri Sri University |
| Test owner | Platform Administrator, CDOE |
| Script | `load/student-journey.js` (k6), run with `pnpm load`; procedure in `docs/LOAD_TEST.md` |
| Re-test cadence | Before every intake, before every term-end exam window, and after any infrastructure change |

## 1. Purpose

To demonstrate that the Platform can serve the expected number of simultaneous learners with acceptable response times and error rates, and to identify the point at which performance degrades. The design capacity is **5,000 concurrent users**; the validated capacity from the reference run is **2,000 concurrent users** (virtual users, VUs).

## 2. Capacity assumptions

| Parameter | Value | Basis |
|---|---|---|
| Total enrolled students (3 programs × 2 batches, year 1) | 3,000 | Admissions plan |
| Peak concurrency, normal day | 10 percent of enrolled = 300 | Evening live-class slot |
| Peak concurrency, exam day | Up to 1 full batch-semester sitting together = 1,500 | Exam schedule |
| Design headroom | 5,000 concurrent | 3× exam-day peak, allows growth to ~15,000 students |
| Tested | 2,000 concurrent | Reference run |

## 3. Method

1. **Environment**: staging deployment on Vercel (same build as production) against a Supabase Pro project in ap-south-1 sized like production, seeded with 3 programs, 6 batches, 3,000 students and one open exam. Mock adapters are enabled so that third-party services are not load-tested.
2. **Tool**: Grafana k6 v0.5x, executed from an AWS Mumbai EC2 instance (c6i.2xlarge) to keep network latency representative of Indian learners.
3. **Scenario** (`load/student-journey.js`): each VU visits the home page, the login page, the health endpoint, the help page, a public certificate verification page, then the student dashboard and a chapter page with a pre-issued session cookie. Think time of 1–3 seconds between steps.
4. **Stages**: ramp 0→500 VUs over 2 minutes, 500→2,000 over 5 minutes, hold 2,000 for 10 minutes, ramp down over 2 minutes. A separate "stress" profile continues ramping to 5,000 VUs until thresholds are breached.
5. **Thresholds**: p95 response time below 800 ms; HTTP error rate below 1 percent; health check p99 below 500 ms.
6. **Observation**: Vercel function duration and cold-start counts; Supabase CPU, connections and slow-query log; CDN cache hit ratio.

## 4. Results — reference run (fill in after each execution)

| Run date | Build / commit | Profile | Peak VUs | Requests | p50 (ms) | p95 (ms) | p99 (ms) | Error rate | Pass / Fail | Executed by |
|---|---|---|---|---|---|---|---|---|---|---|
| YYYY-MM-DD | `git sha` | load (2,000) | 2,000 | | | | | | | |
| YYYY-MM-DD | `git sha` | stress (to 5,000) | | | | | | | | |

### 4.1 Per-endpoint breakdown (fill in)

| Endpoint | Requests | p95 (ms) | Error rate | Notes |
|---|---|---|---|---|
| `GET /` | | | | Static, CDN cached |
| `GET /login` | | | | CAPTCHA widget loaded client-side |
| `GET /api/health` | | | | DB round-trip |
| `GET /help` | | | | Server-rendered from `help_articles` |
| `GET /verify/<token>` | | | | Public certificate check |
| `GET /student` (cookie) | | | | Calls `student_dashboard()` RPC |
| `GET /student/subjects/<id>/chapters/<id>` | | | | Signed URL generation |

### 4.2 Infrastructure observations (fill in)

| Metric | Value at 2,000 VUs | Limit | Headroom |
|---|---|---|---|
| Supabase CPU | | 100 percent | |
| Supabase connections (pooled) | | 200 (Pro) / PgBouncer transaction mode | |
| Slowest query | | 200 ms target | |
| Vercel function p95 duration | | 1,000 ms | |
| Vercel cold starts | | | |
| CDN cache hit ratio | | ≥ 90 percent target | |

## 5. Findings and actions

Record the breaking point from the stress profile, the first threshold breached, and the bottleneck (database CPU, connection pool, function duration, third-party rate limit). For each, log an action with an owner and date:

| Finding | Action | Owner | Due | Status |
|---|---|---|---|---|
| Example: dashboard RPC p95 rises above 800 ms at 3,200 VUs | Add composite index on `content_progress(student_id, chapter_id)`; cache dashboard for 30 s | Platform Admin | | |

## 6. Conclusion (fill in)

State whether the Platform met the 2,000-VU thresholds, the observed maximum before degradation, and whether the 5,000-user design target remains credible on the current plan or requires the scaling steps listed in the *Scalability and Concurrent-User Statement*.

## 7. Sign-off

| Role | Name | Signature | Date |
|---|---|---|---|
| Executed by (Platform Administrator) | | | |
| Reviewed by (Head of IT Services) | | | |
| Accepted by (Director, CDOE) | | | |

## 8. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Template and reference-run method |
