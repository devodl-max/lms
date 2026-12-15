# Server Location and Hosting Statement

| Field | Value |
|---|---|
| Document | Server Location Statement (UGC checklist sections E and G) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Director, CDOE and Head of IT Services, Sri Sri University |
| Published at | `/server-location` on the platform; values mirrored in `platform_settings.server_location` |

## 1. Purpose

UGC requires an online learning platform to define a secure server location and to name the cloud provider, streaming service and backup mechanism. This statement records where every component of the SSU Online & Distance Learning Platform runs and where data is stored, so that students, auditors and inspection teams can see that student data remains within India wherever the law and the service permit.

## 2. Summary

| Component | Provider | Physical location | Data stored |
|---|---|---|---|
| Database (PostgreSQL), Authentication, File Storage, Edge Functions | **Supabase** on Amazon Web Services | **AWS ap-south-1 (Mumbai, Maharashtra, India)** | All student, academic, examination, financial and audit data; uploaded documents, generated PDFs, SCORM packages |
| Database backups and point-in-time recovery | Supabase managed backups (AWS S3) | ap-south-1 (Mumbai), replicated across availability zones within the region | Encrypted database snapshots and WAL archives |
| Web application (Next.js) | **Vercel** | Serverless functions pinned to `bom1` (Mumbai); static assets and edge middleware served from Vercel's global edge network | No persistent data; request logs retained 30 days |
| Primary video streaming | **Bunny Stream** | Bunny storage zone with Indian edge points of presence (Mumbai, Chennai, Delhi); delivered over Bunny CDN | Lecture videos only (no personal data) |
| Backup video host | **YouTube (unlisted)** | Google global CDN | Lecture videos only |
| Live classes, attendance reports, recordings | **Microsoft Teams / OneDrive** (Microsoft 365, India tenant) | Microsoft India data centres (Pune, Chennai) | Meeting metadata, attendance, recordings |
| Student identity | **Google Workspace for Education** | Google India | Account identity only |
| Proctoring | Vendor engaged under contract (adapter; mock in non-production) | India, as contractually required | Exam session recordings and flags |
| Plagiarism | **Turnitin** | Turnitin cloud (US/EU) | Assignment text only, identified by submission reference |
| Payments | **Razorpay** | India | Payment transactions |
| Email / SMS | Resend or Amazon SES (ap-south-1) / MSG91 (India) | India | Message logs |

## 3. Primary data residency

All personal data, academic records, examination data and audit logs reside in the Supabase project hosted in **AWS Asia Pacific (Mumbai), region code ap-south-1**. The region has three availability zones; Supabase stores the primary database and its backups within the region. Encryption at rest uses AES-256 and encryption in transit uses TLS 1.2 or higher. No production database replica exists outside India.

## 4. Edge delivery

Vercel serves the static shell of the application (HTML, JavaScript, CSS, brand images) from edge locations closest to the user, including Indian points of presence. Dynamic pages and API routes execute as serverless functions in Vercel's Mumbai region (`bom1`) so that database round-trips stay within the country. The edge middleware (`src/proxy.ts`) only inspects session cookies and does not persist data.

## 5. Video content

Lecture videos contain teaching material and no student personal data. They are stored on Bunny Stream with adaptive-bitrate transcoding and delivered through Bunny CDN edge nodes in India for low latency on mobile networks. A backup copy of every video is uploaded as an unlisted YouTube video; the player switches to the backup URL automatically if the primary stream fails to load. Both URLs are recorded in `content_items.primary_url` and `content_items.backup_url`.

## 6. Backups and copies

| Copy | Location | Frequency | Retention |
|---|---|---|---|
| Supabase automated daily backup | ap-south-1 | Daily 01:00 IST | 30 days |
| Point-in-time recovery (WAL) | ap-south-1 | Continuous | 7 days |
| Weekly logical dump to University-controlled S3 bucket | ap-south-1, separate AWS account | Weekly | 12 months |
| Storage bucket versioning | ap-south-1 | Continuous | 90 days of versions |
| Video masters | Bunny storage zone + YouTube unlisted | On upload | Life of the course |

## 7. Physical and organisational security

AWS Mumbai facilities are certified to ISO 27001 and SOC 2 Type II and are MeitY-empanelled. Supabase and Vercel maintain SOC 2 Type II reports available to the University under NDA. University staff access the production database only through the Supabase dashboard with SSO and MFA; no direct database credentials are shared with individuals. Service-role keys are stored in Vercel environment variables and rotated every six months.

## 8. Change control

Any change to hosting region, provider or backup location requires approval of the Director, CDOE and the Head of IT Services, a 30-day notice to students via the dashboard, and an update to this statement, the `/server-location` page and `platform_settings.server_location`.

## 9. Contact

Head of IT Services, Sri Sri University, Sri Sri Vihar, Ward No 3, Godi Sahi, Cuttack, Odisha 754006. Email: `it-services@srisriuniversity.edu.in`.
