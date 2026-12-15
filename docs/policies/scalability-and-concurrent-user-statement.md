# Scalability and Concurrent-User Statement

| Field | Value |
|---|---|
| Document | Scalability and Concurrent-User Statement (UGC checklist section R) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Head of IT Services and Director, CDOE, Sri Sri University |
| Settings reference | `platform_settings.concurrent_users = {"design": 5000, "tested": 2000}` |
| Review cycle | Before each intake and after each load test |

## 1. Statement of capacity

The SSU Online & Distance Learning Platform is designed to support **5,000 concurrent users** and has been load-tested to **2,000 concurrent users** with p95 page response under 800 ms and an error rate under 1 percent (see *Load and Stress Test Report*). This is sufficient for the planned enrolment of 3,000 students in the first year and for an exam-day peak in which an entire batch-semester of up to 1,500 students sits an examination at the same time, with a safety factor of three.

## 2. Architecture choices that provide scalability

| Layer | Design | Scaling behaviour |
|---|---|---|
| Web application | Next.js on Vercel; stateless server components and serverless functions; no in-process session state | Scales horizontally and automatically with request volume; no capacity planning needed for the web tier |
| Static assets and images | Vercel CDN with immutable cache headers; `next/image` optimisation; brand images pre-sized | Served from edge; origin load unaffected by number of users |
| Database | Supabase Postgres (Pro plan, dedicated compute) with PgBouncer transaction pooling; indexes on every foreign key and on hot query paths (`content_progress`, `activity_logs`, `exam_attempts`, `notifications`) | Vertical scaling by changing compute size with minutes of downtime; read replicas available for reporting |
| Pagination | Every list endpoint and page paginates (default 25, maximum 100 rows) | Query cost bounded regardless of table size |
| Heavy computation | Result processing, promotion, dropout-risk scoring and PDF generation run as scheduled Edge Function jobs, not in request handlers | Batch work is isolated from the interactive path |
| Video | Bunny Stream adaptive bitrate over CDN; YouTube backup | Streaming load never touches our servers; virtually unlimited concurrency |
| Live classes | Microsoft Teams | Capacity managed by Microsoft (1,000 interactive attendees per meeting; view-only overflow beyond) |
| Exam engine | Autosave every 15 seconds writes a small JSON patch; question papers pre-generated and cached per set; proctoring media streams go directly to the vendor | Exam-day load is dominated by small writes, which Postgres handles comfortably at the tested scale |
| Notifications | Queued and sent by a job in batches with provider rate limits respected | Burst sends (results day) do not block user requests |
| Audit logs | Append-only table partitioned by month | Write throughput and purge cost remain constant |

## 3. Concurrency model and assumptions

| Assumption | Value | Recorded in |
|---|---|---|
| Concurrent user | A signed-in user who makes at least one request in a 5-minute window | ASSUMPTIONS.md |
| Average requests per active user per minute | 4 (page views, autosave, chat polls) | Load script |
| Peak requests per second at 5,000 users | ~330 | Derived |
| Database connections at peak | ≤ 150 pooled connections | Supabase Pro limit 200 (pooled) |
| Supabase compute at design capacity | "Large" (4 vCPU, 8 GB) | Cost plan |
| Vercel plan | Pro, functions in `bom1` | Cost plan |

## 4. Scaling plan by enrolment

| Enrolled students | Expected peak concurrency | Supabase compute | Additional measures |
|---|---|---|---|
| Up to 3,000 | 1,500 | Medium (2 vCPU, 4 GB) | Baseline |
| 3,000–10,000 | 5,000 | Large (4 vCPU, 8 GB) | Enable read replica for reports and analytics; cache dashboard RPC for 30 s |
| 10,000–25,000 | 12,000 | XL (8 vCPU, 16 GB) | Partition `activity_logs` and `content_progress`; move analytics to a nightly materialised view; dedicated exam-day Supabase compute upgrade scheduled 24 h before |
| Above 25,000 | 25,000+ | 2XL or multiple projects per school | Stagger exam slots per program; consider separate project per faculty/school with shared identity |

Compute changes on Supabase are applied from the dashboard and take effect within minutes; the University schedules upgrades during the Sunday maintenance window before each exam period.

## 5. Capacity-protection controls

1. **Rate limiting** per IP and per user on login, OTP, application form and API routes to prevent abuse from consuming capacity.
2. **Exam-day staggering**: the exam scheduler warns if more than 2,500 students are scheduled to start in the same 15-minute slot.
3. **Low-bandwidth mode** reduces payload size for mobile users and cuts median page weight by roughly 60 percent.
4. **Graceful degradation**: if the database is slow, the dashboard shows cached data with a "last updated" note; the video player and reading material continue to work.
5. **Monitoring**: alerts at 70 percent of database CPU or connection pool for 5 minutes trigger a review; at 85 percent during an exam the on-call administrator pre-emptively upgrades compute.

## 6. Verification

Capacity is verified by running `pnpm load` against staging before each intake and before each term-end examination window, and recorded in the *Load and Stress Test Report*. The tested figure in `platform_settings.concurrent_users` is updated only from a signed-off test report.

## 7. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial statement |
