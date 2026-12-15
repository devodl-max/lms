# Backup and Disaster Recovery Plan

| Field | Value |
|---|---|
| Document | Backup and Disaster Recovery (DR) Plan (UGC checklist section G) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Head of IT Services and Director, CDOE, Sri Sri University |
| Review cycle | Six-monthly, and after every DR drill or incident |
| Owner | Platform Administrator, CDOE |

## 1. Objectives

| Metric | Target |
|---|---|
| Recovery Point Objective (RPO) — database | **≤ 5 minutes** using Supabase point-in-time recovery (PITR); ≤ 24 hours from daily snapshot if PITR is unavailable |
| Recovery Time Objective (RTO) — full platform | **≤ 4 hours** for restoration in the same region; ≤ 24 hours for restoration in an alternate region |
| RPO / RTO — video content | 0 / immediate (automatic failover to backup host) |
| RPO — uploaded files (Storage) | ≤ 15 minutes (object versioning) |
| Backup verification | Monthly restore test; quarterly full DR drill |

## 2. Scope

Covers the Supabase project (Postgres, Auth, Storage, Edge Functions), the Vercel deployment, environment secrets, lecture videos on Bunny Stream and YouTube, Microsoft Teams recordings, and the source-code repository. Third-party SaaS data (Razorpay, Turnitin, proctoring vendor) is backed up by those providers under contract and reconciled from our own records.

## 3. Backup schedule

| Asset | Method | Frequency | Retention | Location |
|---|---|---|---|---|
| Postgres database | Supabase PITR (WAL archiving) | Continuous | 7 days | AWS ap-south-1 |
| Postgres database | Supabase automated snapshot | Daily 01:00 IST | 30 days | AWS ap-south-1 |
| Postgres database | `pg_dump` logical backup via Edge Function job `backup.weekly` to University S3 bucket (separate AWS account, Object Lock enabled) | Weekly, Sunday 02:00 IST | 12 months | AWS ap-south-1 |
| Storage buckets (documents, PDFs, submissions, SCORM) | Bucket versioning + weekly sync to University S3 | Continuous / weekly | 90 days of versions; 12 months of weekly copies | AWS ap-south-1 |
| Auth users and MFA factors | Included in database backup | As above | As above | As above |
| Edge Functions, migrations, application code | Git repository (GitHub, protected `main`) with tagged releases | On every merge | Permanent | GitHub + mirror on University GitLab |
| Environment variables and secrets | Encrypted export to University password vault | On every change | Last 10 versions | On-premises vault, Cuttack |
| Lecture videos | Primary on Bunny Stream; backup copy on YouTube (unlisted); original MP4 retained in Bunny storage zone | On upload | Life of the course | Bunny CDN, Google |
| Teams recordings | Service-account OneDrive with 2-year retention label; link stored in `sessions.recording_url` | Automatic | 2 years | Microsoft India |
| Proctoring recordings | Vendor store with 5-year contractual retention; hash and flags mirrored in `proctoring_sessions` | Per exam | 5 years | India |

## 4. Failure scenarios and recovery procedures

### 4.1 Accidental data deletion or bad migration
1. Identify the timestamp of the harmful change from `activity_logs` or the migration log.
2. Use Supabase PITR to restore to a new project at T-1 minute.
3. Extract the affected tables with `pg_dump --table` and replay them into production, or promote the restored project if the damage is wide.
4. Verify with the monthly restore checklist (row counts, latest enrolment, latest payment, latest exam attempt).

### 4.2 Supabase regional outage
1. Status page shows "Degraded"; students see the maintenance banner.
2. If the outage exceeds 2 hours, create a new Supabase project in the alternate region (ap-southeast-1 Singapore, temporary and announced) from the latest logical backup; update Vercel environment variables; redeploy.
3. Return to ap-south-1 once the region recovers, replaying changes from the interim period; India data residency is restored within 72 hours.

### 4.3 Vercel outage
1. The repository contains a Dockerfile; the application can be run on the University's standby VM in Cuttack or on AWS App Runner in Mumbai within 2 hours.
2. DNS TTL is kept at 300 seconds to allow a quick switch.

### 4.4 Primary video host failure
1. The player detects a load or playback error on the Bunny URL and switches automatically to `backup_url` (YouTube unlisted). No operator action is required.
2. The job `video.healthcheck` probes a sample of primary URLs every 15 minutes and raises an incident if more than 5 percent fail.
3. If Bunny is down for more than 24 hours, Admin flips `platform_settings.video_primary` to the backup adapter so all new uploads go to the backup host first.

### 4.5 Exam in progress during an outage
1. Attempts autosave every 15 seconds; the exam engine allows resume within the `grace_minutes` window (default 10 minutes).
2. If the outage exceeds the grace window, the Controller of Examinations extends the exam window for affected students or reschedules them under the examination SOP, using `exam_attempts` autosave data and proctoring logs as evidence.

### 4.6 Security incident (compromise of credentials)
1. Rotate the Supabase service-role key, Vercel tokens and all adapter API keys from the vault.
2. Force sign-out of all sessions; require MFA re-enrolment for staff.
3. Review `activity_logs` for the compromise window; notify the DPO for the breach-notification process.

## 5. Roles

| Role | Responsibility |
|---|---|
| Platform Administrator | Executes recovery, maintains runbooks, runs restore tests |
| Head of IT Services | Declares a disaster, approves alternate-region operation |
| Director, CDOE | Communicates with students and faculty; decides academic contingencies |
| Controller of Examinations | Decides on exam rescheduling |
| DPO | Breach assessment and notifications |

## 6. Testing and evidence

- **Monthly**: restore the latest snapshot to a scratch project; run `scripts/verify-restore.sql`; record the result in the DR log.
- **Quarterly**: full drill including Vercel redeploy from a clean checkout and video failover test; minutes filed in `/admin/compliance` under section G.
- **Annually**: tabletop exercise with CDOE leadership covering an exam-day outage.

## 7. Communication

Incidents are posted on `/status` within 15 minutes of detection, with updates at least hourly. Students are additionally notified by dashboard banner and SMS for any outage affecting a scheduled examination or live class.

## 8. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial plan |
