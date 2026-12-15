# Demo seed

`pnpm db:seed` (runs `node seed/seed.mjs`) loads a complete, idempotent demo dataset into the database in `DATABASE_URL`, creating auth users through the Supabase Admin API. It takes about 30 seconds and can be re-run at any time to reset demo data.

## What is created

| Area | Data |
|---|---|
| Programmes | MBA (PG, 4 semesters), MCA (PG, 4), BBA (UG, 6) with fee structures, eligibility, grading, promotion and degree rules |
| Batches | Jan-2026 and Jul-2026 for each programme, plus a completed BBA batch for the graduates |
| Curriculum | MBA semester 1 in full: 6 subjects × 3 modules × 3 chapters, each chapter with video (primary + backup URL, video index), PDF and reading; chapter quizzes, in-video quizzes, 15-question bank per subject, 2 assignments per subject. MCA and BBA semester 1 with lighter content |
| People | super admin, admin, 6 faculty (one also a mentor), 3 mentors, 2 evaluators, 1 proctor, 40 students |
| Lifecycle | 4 applicants (APPLICANT, VERIFIED, SHORTLISTED, FEE_PAID), 30 active MBA students, 3 MCA, 1 BACKLOG, 1 GRADUATED and 1 ALUMNI with marksheet, provisional and degree certificates |
| Classes | Timetable template, generated sessions with attendance and recordings for past classes, one class today and one starting about 10 minutes after seeding |
| Exams | A completed MBA Jan-2026 term-end cycle: papers, registrations, hall tickets, attempts with proctoring flags, evaluations, processed and published results, promotion run |
| Engagement | Content progress (fast and slow learners), quiz attempts, graded submissions with similarity scores, feedback, journals, badges, forums, groups, wikis, chat |
| Fees | Fee heads, invoices (paid, due and overdue), payments with receipts, one requested and one processed refund |
| Platform | Announcements, notifications, academic calendar with holidays, support tickets, course reviews, help articles (from `docs/USER_GUIDES`), compliance documents (from `docs/policies`), about 500 activity-log rows, one ERP API key |

## Demo logins

Password for every account: `Ssu@2026!` (sign in through the Staff tab). The full table is in the root [README](../README.md#demo-logins).

## Notes

- The seed prints a degree-certificate verification URL and a fresh ERP API key at the end; the key is shown only once.
- `tests/smoke/flows.mjs` enrols the SHORTLISTED applicant through the payment webhook. Re-run the seed afterwards to restore the demo state.
- Never run the seed against production: it creates accounts with a shared password and pre-marks staff as MFA-enrolled.
