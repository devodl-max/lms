# Cost Optimisation Strategy

| Field | Value |
|---|---|
| Document | Cost Optimisation Strategy (UGC checklist section R) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Finance Officer and Director, CDOE, Sri Sri University |
| Review cycle | Quarterly, with the CDOE budget review |

## 1. Objective

To deliver a reliable, UGC-compliant online learning platform at a predictable cost per student, by choosing managed services with usage-based pricing, avoiding duplicated infrastructure, and reviewing spend against enrolment every quarter. The target is a total platform cost below **INR 400 per enrolled student per year** at 3,000 students, falling as enrolment grows.

## 2. Guiding principles

1. **Managed over self-hosted**: Supabase, Vercel, Bunny, Microsoft 365 and Razorpay replace servers the University would otherwise have to staff and patch.
2. **Pay for use, not for peak**: serverless web tier and CDN charge by traffic; only the database has fixed compute, sized for the median and upgraded briefly for exam weeks.
3. **Do not re-host what a partner already hosts**: Teams recordings stay on OneDrive, videos stream from Bunny, Turnitin and proctoring media stay with the vendor.
4. **One platform, many programs**: all programs, batches and roles share one database and one deployment; adding a program adds rows, not infrastructure.
5. **Measure cost per student**: finance receives a quarterly cost report by service alongside enrolment numbers.

## 3. Cost structure and controls

| Service | Pricing driver | Estimated monthly cost at 3,000 students | Controls |
|---|---|---|---|
| Supabase Pro (database, auth, storage, functions) | Fixed plan + compute size + storage GB + bandwidth | USD 25 + USD 60 (Medium compute) + ~USD 20 storage | Scale compute up only for exam weeks; purge expired data per retention policy; store PDFs compressed; 7-day PITR instead of 28 |
| Vercel Pro | Seats + function execution + bandwidth | USD 20 per seat (2 seats) + ~USD 30 usage | Static rendering of public pages; image optimisation with fixed sizes; immutable caching; functions in one region |
| Bunny Stream + CDN | Storage GB + streaming GB | ~USD 40 for 2 TB storage and 10 TB delivery | Encode at 360p/720p/1080p only; default 480p on mobile; low-bandwidth audio-only mode; delete superseded versions after 90 days |
| YouTube (unlisted backup) | Free | 0 | Backup only; not used for primary delivery to avoid advertising and policy risk |
| Microsoft 365 (Teams) | Existing University tenant; one licensed service account | Marginal | Students join as guests, no licences required |
| Google Workspace for Education | Existing University tenant | 0 | Student accounts under the education plan |
| Proctoring vendor | Per exam attempt | ~INR 60–120 per attempt; used only for term-end exams | AI-only proctoring by default; live human proctor only for flagged attempts or high-stakes papers; internal quizzes are not proctored |
| Turnitin | Annual licence per student | Per University contract | Enabled per assignment by faculty, not on every submission |
| Razorpay | 2 percent per transaction (standard) | Pass-through | UPI and net-banking preferred (lower MDR); instalment schedule reduces failed large payments |
| SMS (MSG91) | Per message | ~INR 0.20 per SMS; ~INR 3,000 | SMS only for OTP, status changes and exam reminders; everything else by email, push and dashboard |
| Email (Resend / SES) | Per 1,000 emails | ~USD 10 | Daily digest option for notifications |
| Monitoring / error tracking | Free tiers | 0 | Upgrade only if event volume requires |

Estimated total: roughly USD 250–300 per month plus per-exam proctoring and transaction fees, which is well inside the per-student target.

## 4. Specific optimisation measures

### 4.1 Database
- Monthly partitioning of `activity_logs` and automatic purge after 3 years keep storage and index size bounded.
- Dashboard and analytics RPCs are cached for 30 seconds under load; reports run against a nightly materialised view rather than live tables.
- Connection pooling (PgBouncer) avoids over-provisioning compute for connection count.

### 4.2 Storage and bandwidth
- Student uploads are limited to 10 MB per document and compressed PDFs; receipts, hall tickets and marksheets are generated once and cached.
- Signed URLs with 1-hour expiry prevent hot-linking of files and video.
- Download permission is off by default (`platform_settings.download_default = false`), reducing egress.

### 4.3 Compute
- All scheduled jobs run on Supabase Edge Functions (included in the plan) instead of a separate worker server.
- PDF generation runs on demand and is cached in Storage; bulk generation (hall tickets for a batch) runs once as a job.

### 4.4 Video
- Faculty record at 720p; the SOP sets a 20-minute maximum per video, which reduces encoding and storage cost and improves completion rates.
- Bunny delivery is restricted to the University domain (token authentication) to prevent bandwidth theft.

### 4.5 People
- Mock adapters and one-command local setup mean developers do not need paid sandboxes; staging uses the free Supabase tier with a reduced seed.

## 5. Governance

| Activity | Frequency | Owner |
|---|---|---|
| Cost report by service with cost per student | Quarterly | Platform Administrator → Finance Officer |
| Review of Supabase compute size against CPU utilisation | Monthly | Platform Administrator |
| Review of proctoring and SMS spend against exam and notification volumes | After each exam window | Controller of Examinations |
| Vendor contract and plan review | Annual | Director, CDOE with Purchase Committee |
| Budget alerts (Vercel, Supabase, AWS, Bunny) set at 80 percent of monthly budget | Continuous | Platform Administrator |

## 6. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial strategy |
