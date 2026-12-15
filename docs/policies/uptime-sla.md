# Platform Uptime Service Level Agreement

| Field | Value |
|---|---|
| Document | Uptime SLA (UGC checklist section G — high uptime assurance) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Director, CDOE and Head of IT Services, Sri Sri University |
| Status page | `/status` (public) |
| Review cycle | Annual |

## 1. Commitment

Sri Sri University commits that the Online & Distance Learning Platform will be available to students and staff for at least **99.5 percent of each calendar month**, measured outside the announced maintenance windows. 99.5 percent allows for at most 3 hours 39 minutes of unplanned downtime in a 30-day month. During scheduled examination windows the target is raised to **99.9 percent** and no maintenance is performed.

## 2. Definitions

| Term | Meaning |
|---|---|
| Available | The `/api/health` endpoint returns HTTP 200 within 2 seconds and a signed-in user can load their dashboard and open a chapter page |
| Downtime | Any 1-minute interval in which the Platform is not Available, confirmed by two independent monitoring probes |
| Degraded | Core pages load but one integration (video, Teams, payments, proctoring, SMS) is failing; counted separately and reported, not counted as downtime |
| Maintenance window | A pre-announced period during which downtime is excluded from the calculation |
| Monthly uptime | (Minutes in month − maintenance minutes − downtime minutes) ÷ (Minutes in month − maintenance minutes) × 100 |

## 3. Service components and dependency targets

| Component | Provider SLA | Our monitoring |
|---|---|---|
| Web application | Vercel 99.99 percent | External HTTP probe every 60 seconds from Mumbai and Bengaluru |
| Database, Auth, Storage | Supabase 99.9 percent (Pro plan) | `/api/health` checks DB round-trip and storage signed-URL generation |
| Video streaming | Bunny 99.9 percent; YouTube backup | Player failover metric; 15-minute probe of sample URLs |
| Live classes | Microsoft 365 99.9 percent | Graph API probe before each session batch |
| Proctoring | Vendor 99.5 percent during exam windows | Pre-exam vendor status check |
| Payments | Razorpay 99.9 percent | Webhook latency alert |
| SMS / Email | MSG91 / Resend 99.5 percent | Delivery-rate alert below 95 percent |

## 4. Maintenance windows

- **Regular**: Sundays 02:00–05:00 IST, at most twice a month. Announced at least 72 hours in advance on `/status`, the dashboard banner and by email.
- **Emergency**: security patches may be applied with 2 hours notice; limited to 30 minutes and never during an examination.
- **Exam blackout**: no deployments or maintenance from 24 hours before the first exam in an `exam_schedules` window until 2 hours after the last exam ends. The deployment pipeline enforces this by reading the exam calendar.

## 5. Monitoring and status page

1. `/status` shows the current state of each component (Operational / Degraded / Outage / Maintenance), the last 90 days of daily uptime and active incident notes.
2. Monitoring probes write to the status store every minute; three consecutive failures open an incident automatically and page the on-call administrator.
3. The health endpoint `/api/health` reports database latency, storage reachability, queue backlog and build version in JSON for external monitors.
4. Structured logs and the error-tracking hook capture application errors with request IDs for post-incident analysis.

## 6. Incident response times

| Severity | Example | Acknowledge | Update frequency | Target resolution |
|---|---|---|---|---|
| S1 Critical | Platform down, exam in progress affected, data breach | 15 minutes, 24×7 | Every 30 minutes | 4 hours |
| S2 High | Login failing for a role, video not playing on both hosts, payments failing | 30 minutes, 24×7 | Hourly | 8 hours |
| S3 Medium | One feature broken with a workaround, Teams link missing for a session | 2 working hours | Daily | 2 working days |
| S4 Low | Cosmetic issue, report formatting | 1 working day | On resolution | Next release |

## 7. Remedies

The Platform is operated by the University for its own students; no financial credits apply. If monthly uptime falls below 99.5 percent, the Platform Administrator submits a root-cause report to the Director, CDOE within 5 working days, and the Academic Governance Committee may extend assignment deadlines or exam windows affected by the outage. Two consecutive months below target trigger a review of hosting plans and providers.

## 8. Exclusions

Downtime caused by a student's own device or internet connection, by force majeure, by a third-party integration outage that does not prevent core learning (recorded as Degraded), or during announced maintenance windows is excluded from the calculation.

## 9. Reporting

Monthly uptime, incident count and mean time to recovery are published on `/status` and included in the CDOE quarterly report to the Academic Governance Committee. Reports are retained in `/admin/compliance` under section G for inspection.

## 10. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial SLA |
