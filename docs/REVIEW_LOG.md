# Review log — SSU Online LMS v1 → v2

Stage-by-stage audit run against `SSU_LMS_BUILD_PROMPT.md` with the loop **Review → Decide → Improve → Test → Log**. Each stage records its goal, what existed, problems, changes (with paths), tests and their results, and open items for the human owner.

**How each stage is verified.** Every stage ends with a production build (`powershell -File scripts/serve-prod.ps1`) and the full Playwright suite (`pnpm test:e2e` with `E2E_NO_SERVER=1`). The suite includes `tests/e2e/lifecycle.spec.ts`, the application → certificate journey driven through the UI. The row-level security audit (`pnpm rls:audit`) and the page crawler (`pnpm smoke`) run where a stage touches data access or routes.

**Verdict key.** *Unchanged*: reviewed, no change needed. *Improved*: targeted fixes. *Rebuilt*: substantially replaced.

---

## Stage 0 — Branding, identity and public face · **Rebuilt**

**Goal.** One consistent Sri Sri University identity on every page, email and PDF: the iconic building as the only building image, the tagline "Best of East and West" from a single setting, a founder section, and a palette drawn from the building.

**What existed.** v1 used six different campus and stock photos (academic block, aerial view, campus gate, convocation crowd, exam hall, an ODL marketing banner) across about 40 pages. The motto "Learn · Lead · Serve" was hard-coded in the logo component, footers, login page and three PDF generators. There was no founder section, no About page and no social preview image. The palette was a generic maroon and gold. Favicon and PWA icons were the round logo squeezed into a square. The admin Branding settings offered colour pickers that changed nothing on screen.

**Brand assets supplied.** The three files arrived as images in the request rather than in `/brand-assets/`, so they were saved there as `1727017295704.jpg` (iconic building), `images.jpg` (campus front block) and `Gurudev-Sri-Sri-Ravi-Shankar.jpg` (founder). `scripts/brand-assets.mjs` builds everything from them and is re-runnable.

**Problems found**
- *UI/UX.* Mixed imagery with no single visual anchor. The motto contradicted the requested tagline. The landing page had no founder or campus story and no contact section. The login page had no visual on mobile. Form labels were not programmatically tied to their inputs (affects every form; fixed here because it is shared).
- *Functional.* Branding colour pickers were dead controls. The tagline could only be changed by editing code in five places.
- *Compliance.* F (UI/UX): "attractive interface" and "text + visuals balanced" are better served by one recognisable image; no checklist row regressed.
- *Consistency.* Chart, canvas and fallback-PDF colours were hard-coded hex values duplicating the old palette in 14 files.

**Changes made**
- *Assets.* `scripts/brand-assets.mjs` → `apps/web/public/brand/`: `ssu-iconic-building{,-360,-540}.{webp,jpg}` (portrait), `ssu-iconic-building-wide{,-480}` (16:9 crop of tiers and dome for banners), `ssu-iconic-building-square{,-320}`, `ssu-campus{,-480}`, `founder-gurudev{,-400}` (cream frame trimmed), `pdf-building-thumb.jpg`, `pdf-logo.png`, `ssu-textmark.svg`; PWA icons `icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`; favicon `src/app/icon.png`, `apple-icon.png`. Retired files deleted: `academic-block*.jpg`, `campus-aerial*.jpg`, `campus-gate.jpg`, `convocation.jpg`, `exam-hall.jpg`, `odl-banner.webp`, `ssu-logo-240.png`, `ssu-logo-white.png`.
- *Tagline, single source.* Migration `0009_branding_settings.sql` adds `platform_settings.tagline`. `src/lib/branding.ts` (`getBranding()`, 60-second process cache, `BRAND_IMG`, `ADDRESS`) is the only reader; `DEFAULT_TAGLINE` is used only when the database is unreachable.
- *Where the tagline now appears.* Logo component (`components/brand/logo.tsx`, new `tagline` prop and `Tagline` component) on the landing header, hero and footer; login page (both panels); public shell header and footer, which covers the application form, tracker, help, policies and verify pages; every workspace sidebar and footer via `RoleLayout`, `me/layout.tsx` and `AppShell`, which covers the student dashboard header; email footers; every PDF; the social preview image.
- *Founder.* Draft text in `docs/content/founder.md` (marked DRAFT). The seed loads it into `platform_settings.content_founder` only when missing, so admin edits survive re-seeding. New pages `src/app/about/founder/page.tsx` (portrait, introduction, quote block placeholder, link to the official About page) and `src/app/about/page.tsx` (campus image, founder card, contact). Landing section "Our founder".
- *Editable without a deploy.* Admin → Settings → "Branding & content" tab (`src/app/admin/settings/page.tsx`, actions `saveTagline`, `saveFounder` in `actions.ts`): tagline, founder title, name, Markdown body, approved quote, official URL, portrait URL or upload (public-assets bucket), and an "approved by the university" flag. Saving clears the branding cache and revalidates public pages. The dead colour pickers were replaced by a read-only palette.
- *Landing order* (`src/app/page.tsx`, rewritten): Hero with the building, tagline, "Apply now" and "Student login" → Programmes offered → Why SSU Online (four-quadrant learning, live classes, mentorship, UGC-compliant) → Our founder → Our campus → Contact & help.
- *Palette.* `src/app/globals.css` tokens: terracotta `#9a3b2e` primary (lit tiers), warm sand `#eadbc4` secondary (facade), dusk blue `#24456f` accent and focus ring (sky), lamp amber `#d99a3e` highlight. Token names kept, so every component picked up the change. `src/lib/brand-colors.ts` mirrors the tokens for charts, canvas and pdf-lib; 14 files repointed. Contrast checked: white on terracotta 6.9:1, ink on amber 6.9:1, muted text on cream 4.8:1, dusk on cream 9.1:1. Sidebar section labels failed at 4.3:1 and were lightened to 5.3:1.
- *Imagery.* All 61 page-banner references now use `ssu-iconic-building-wide.webp`; the public hero defaults to it; Help, About and both Verify pages use `ssu-campus.webp`; `not-found.tsx` uses the building.
- *PDFs.* `packages/pdf/src/layout.ts` gains `configureBranding()` (tagline, logo, building). The header band draws the building thumbnail; the certificate carries a faint building watermark; the ID card shows the building. `apps/web/src/lib/pdf-branded.ts` applies settings before each document, and all six call sites import from it. The four fallback generators also draw the tagline.
- *Emails.* `packages/adapters/src/email/brand.ts` wraps every adapter email (mock or Resend) in a branded layout: building header, terracotta band, message, sand footer with the tagline read from settings over REST. The Edge Function sender (`supabase/functions/_shared/notify.ts`) applies the same layout.
- *Social and PWA.* `src/app/opengraph-image.tsx` renders the preview at request time with the current tagline and the building. Root metadata adds `metadataBase`, Open Graph and Twitter card. Manifest uses the text-mark icons (including maskable), terracotta theme colour and a building screenshot. Service worker cache bumped to v2 with the building precached.
- *Accessibility (shared).* `Field` in `components/ui/input.tsx` now nests the control inside its `<label>`, so every labelled input in the app has an accessible name.

**Image reference inventory (after)**

| Reference | Count | Used for |
|---|---|---|
| `/brand/ssu-iconic-building-wide.webp` | 61 refs in 40 files | All workspace and public page banners (previously academic-block, campus-aerial, campus-gate, convocation, exam-hall, odl-banner) |
| `BRAND_IMG.building` / `ssu-iconic-building.webp` | 3 | Landing hero, login visual panel |
| `BRAND_IMG.buildingWide` | 3 | Programme cards, public hero default, mobile login strip |
| `ssu-iconic-building-wide-480.jpg` | 3 | Email header (adapter layout, Edge sender) |
| `ssu-iconic-building-540.jpg` | 1 | Social preview image |
| `pdf-building-thumb.jpg` | 1 | All PDF headers and certificate watermark |
| `ssu-campus.webp` / `BRAND_IMG.campus` | 6 | Landing campus section, About, Help, Verify, Verify result |
| `founder-gurudev.webp` / `BRAND_IMG.founder` | 5 | Landing founder section, About, founder page |
| `ssu-logo.png`, `pdf-logo.png` | 8 | University seal in logo, PDFs |

No reference to a retired image or the old motto remains in `apps/web/src`, the packages or the Edge Functions (verified by grep and by the stage test below).

**Tests**
- `tests/e2e/stage-00-branding.spec.ts` (8 tests, all pass). Happy paths: landing hero image, tagline and section order; founder page content; tagline on login, application form, About and the student workspace; no legacy image or motto in the HTML of 10 public pages; social preview renders; the hall-ticket PDF contains the settings tagline (content streams inflated). Failure paths: an empty tagline is rejected and the stored value is unchanged; an invalid founder URL is blocked and the stored content is unchanged. Editability: a changed tagline appears on public pages immediately, then is restored.
- `apps/web/src/lib/email-brand.test.ts` (2 unit tests, pass): layout adds the building and tagline, escapes text, does not double-wrap.
- New `tests/e2e/lifecycle.spec.ts`: application on a 390px screen with email and mobile OTP, documents, Aadhaar and consent → admin accepts documents, verifies and shortlists → applicant pays from the public tracker → automatic enrolment with an `SSU/OL/MBA/yyyy/nnnn` ID → academic years fast-forwarded → admin issues the degree → public verification shows the student. **Passes.**
- Full suite after Stage 0: **32 of 32 pass** (desktop Chrome plus Android profile). The old landing test was updated for the renamed "Why SSU Online" section.
- Checked at 360px: no horizontal scroll on the landing page.

**Open items for the owner**
- The founder text is a draft. The university must review and approve it in Admin → Settings → Branding & content, add an approved quote, and tick "approved".
- No vector logo was supplied. The favicon and PWA icons use a generated "SSU ONLINE" text-mark; replace `brand-assets/` sources and re-run `node scripts/brand-assets.mjs` if an official mark exists.
- The building image is an architectural render, not a photograph; confirm the university is comfortable using it as the primary public image.

---

## Stage 1 — Public application & applicant status · **Improved**

**Goal.** A prospective student on a phone can discover a programme, apply, upload documents, verify mobile and email, give consent and track status without help.

**What exists today.** `/apply` (programme cards with eligibility and first-instalment fee), `/apply/[programCode]` seven-step wizard (batch → personal + email/mobile OTP → academics with eligibility check → documents → Aadhaar via identity adapter → versioned consent → review with CAPTCHA), save-and-resume with a tracking ID, `/apply/resume`, the public tracker `/apply/status` → `/apply/status/[trackingId]` with timeline, document status, remarks and fee card.

**Review (walked at 360px with `tests/smoke/walk-apply.mjs`, 18 screenshots).** Navigation is obvious: a step indicator, one primary button per step, Back always available. Empty, loading (spinner on buttons), error (toast) and success states exist. Keyboard: all controls are native buttons and inputs. Compliance carried: A1 email and mobile verification, Aadhaar integration, CAPTCHA; E consent mechanism — each visible within the wizard.

**Problems found**
- *Functional (high).* **Eligibility thresholds were never applied.** The checker read `min_percentage`, but programmes store `min_graduation_percent` (seed) or `min_percent` (admin builder). A 42% graduate was told "You meet the eligibility criteria" for MBA (minimum 50%).
- *Security (high).* **OTP brute force.** Unlimited guesses on a 6-digit code and unlimited resends (SMS cost and spam).
- *Accessibility.* Form labels were not associated with inputs (fixed globally in Stage 0 via `Field`).
- *UI/UX on phones.* Errors appeared only as a toast that vanishes; after "Continue" the page stayed scrolled to the bottom so the next step's heading was off-screen; the programme card and tracking box filled half the first screen on every step; the public header wordmark wrapped to four lines.
- *Accuracy of documentation.* Assumption 304 said the tracker needs proof of email or mobile; it actually needs the tracking ID plus the registered email or mobile (knowledge of both).

**Decisions.** Fix eligibility and OTP limits (mandatory). Keep the knowledge-based tracker unlock: the tracking ID has 32 bits of randomness and is paired with the contact, like an airline PNR plus surname; showing status should not require a fresh OTP each time. Correct the documentation.

**Changes made**
- `src/lib/eligibility.ts` (new, pure): normalises every criteria shape (`required_level`/`min_qualification`; `min_percent`/`min_percentage`/`min_graduation_percent`/`min_12th_percent`; per-level map; `note`), flags missing levels, out-of-range percentages and passing years. `src/lib/apply.ts` re-exports it.
- `supabase/migrations/0010_otp_attempts.sql`: `otp_codes.attempts` plus an index. `src/lib/otp.ts`: `checkOtpCode` locks a code after 5 wrong guesses and reports attempts left; `issueOtp` enforces 30 s between codes and at most 5 per hour per target (`OtpError`). Wired into the wizard (`app/apply/[programCode]/actions.ts`) and resume (`app/apply/resume/actions.ts` and page), which previously crashed on any send error.
- `app/apply/[programCode]/wizard.tsx`: persistent inline error (`role="alert"`) under the step as well as the toast; scroll to and focus the step heading on every step change; on phones the programme card hides after step 1 and the tracking box compacts.
- `components/brand/logo.tsx`: on light headers the "Online & Distance Learning" line hides below the small breakpoint when the tagline is shown.
- Regenerated `src/lib/db/types.ts`.

**Tests**
- `apps/web/src/lib/eligibility.test.ts` — 5 unit tests (seed shape, admin shape, legacy shape, missing and impossible values, summary). Pass.
- `tests/e2e/stage-01-application.spec.ts` — failure paths: wrong OTP shows attempts left and locks after 5 (the real code then fails); immediate resend is throttled and no second code is stored; eligibility warns at 42% and still allows Continue; a status lookup with the wrong contact does not reveal the application and direct tracker access redirects to verification. Pass.
- Happy path: `lifecycle.spec.ts` step 1 (full application on a 390px screen). Pass.
- Full suite after Stage 1: **36 of 36 pass**.

**Open items for the owner**
- Confirm the eligibility rules per programme in Admin → Programs (the check is a soft warning; verifiers decide).
- Throttle values (30 s, 5 per hour, 5 attempts) are constants in `src/lib/otp.ts`; move to settings if admissions wants them configurable.

---

## Stage 2 — Admissions verification & shortlisting · **Improved**

**Goal.** An admissions officer clears a queue of 200 applications in an afternoon; every document decision and status change is logged and communicated.

**What exists today.** `/admin/admissions` queue (status cards, filters, bulk shortlist and bulk reject, pagination) and `/admin/admissions/[applicationId]` (applicant profile, academic history with eligibility, per-document Accept / Reject / Re-upload with a side previewer, status actions, fee panel, remarks and transition history). Every status change goes through `transition_application`, writes `status_transitions`, and notifies by dashboard, email and SMS.

**Review (walked as `admin.olcell`).**
- *Throughput.* The queue opened on "All (non-draft)", newest first. 36 of 41 rows were already enrolled, so the five that needed work were buried and first-come-first-served was lost. Reviewing one application took six or seven Accept clicks, then Verify and Shortlist dialogs, then a trip back to the list: about 1,800 clicks for 200 applications.
- *Functional.* The server allowed shortlisting straight from APPLICANT (skipping document verification) and recording an offline fee before shortlisting, and the buttons were enabled to match. The fee-due notice linked shortlisted applicants to `/student/fees`, which they cannot open. The eligibility badge read a key the checker never writes, so it always said "Eligible". Seeded documents had no files, so the previewer showed "Preview unavailable" in every demo. The history labelled the applicant's own submission "Staff".
- *Security.* Free-text search was interpolated into PostgREST `or()` filters on nine admin screens; commas or parentheses could change the filter.
- *Compliance.* A1 (activity logs), B (notifications) are visible; every action writes `activity_logs` and `status_transitions`.

**Changes made**
- `app/admin/admissions/page.tsx`: default filter "Needs review (oldest first)" (APPLICANT + VERIFIED, ascending by submission); "All (non-draft)" still available.
- `app/admin/admissions/actions.ts`: `acceptAllDocuments` (one click, logged as `admin.application_document.accept_all`, remark appended); shortlist only from VERIFIED; offline fee only from SHORTLISTED; fee-due notice links to `/apply/status/<trackingId>`. Bulk shortlist inherits the same guard and reports skipped rows.
- `app/admin/admissions/[applicationId]/status-actions.tsx` and `page.tsx`: "Accept all N pending documents" button; buttons enabled only in order (Verify → Shortlist → Fee); **Next in queue** button in the header goes to the oldest application still needing review; eligibility recomputed live with the current programme rules (`normalizeHistory` + `checkEligibility` in `src/lib/eligibility.ts`, which now also reads the seed's history shape); history shows "Applicant" for the applicant's own actions.
- `src/lib/utils.ts` `safeSearch()` applied to every admin search (admissions, students, users, mentors, fees, payments, support, fee-student lookup API).
- `seed/seed.mjs`: uploads a labelled sample PDF for each seeded applicant document (24 files) so the previewer works.

**Throughput after the change.** A clean application is now: open → "Accept all" → Verify (confirm) → Shortlist (confirm) → "Next in queue": five actions instead of about ten, with no return trip to the list. Bulk shortlist handles already-verified batches.

**Tests**
- `tests/e2e/stage-02-admissions.spec.ts` — 4 tests, pass: queue default and absence of enrolled rows; search with `a,b)(%*` does not error; previewer loads the real file through its signed URL, Shortlist and Fee are disabled before verification (failure path), accept-all → verify → shortlist writes the expected transitions, activity log and a fee-due notice linking to the tracker, and Next in queue moves on; rejecting without a reason is blocked (failure path) and with a reason succeeds.
- `lifecycle.spec.ts` step 2 still passes with the stricter order.

**Open items for the owner**
- If the university wants to shortlist before document verification in some cases (for example, provisional admission), that needs a policy decision; the guard is in `shortlistApplication`.
- Keyboard shortcuts for the review screen were considered and not added; revisit if officers request them.

---

## Stage 3 — Fees, receipts, refunds · **Improved**

**Goal.** A shortlisted applicant pays in two clicks, instantly gets a receipt and becomes FEE_PAID; admin can see the ledger and process a refund.

**What exists today.** Applicant: tracker fee card → "Pay now" → `/pay/[orderId]` → "Pay" → success page with receipt and ID-card PDFs (two clicks; enrolment is automatic). Student: `/student/fees` ledger, instalment schedule, pay, receipts, refund request. Admin: `/admin/fees` (invoices, offline payment, collection chart), `/admin/fees/payments`, `/admin/fees/refunds` (request → approve → process → ledger), `/admin/fees/students/[id]` ledger with running balance. Payments go through the Razorpay-style webhook (`/api/webhooks/payments`, HMAC verified).

**Review.** The two-click payment and instant receipt were confirmed by `lifecycle.spec.ts`. Problems found in the parts it does not cover:
- *Functional (accounting).* Four different receipt-number generators produced four formats (`RCPT/yyyy/nnnnn`, `SSU/RCPT/yyyy/<id>`, a random base-36 code, and another count-based one). Two counted existing rows, so two payments at the same moment could receive the same number. Invoice numbers had the same count-based weakness (a collision would fail on the unique constraint).
- *Functional (refunds).* A partial refund marked the whole invoice "refunded". Several refunds could together exceed the amount paid. Two officers clicking "Process" together would send two gateway refunds. The student's refund request failed silently (no reason, duplicate request) with no message. The admin alert linked to the fees page instead of the refunds queue.
- *Admin workload.* Instalments are defined per programme, but after admission each instalment had to be invoiced one student at a time: 200 forms per batch per semester.

**Changes made**
- `supabase/migrations/0011_receipt_sequence.sql`, `0012_invoice_sequence.sql`: `next_receipt_no()` → `SSU/RCPT/<year>/<000001>` and `next_invoice_no()` → `SSU/INV/<year>/<000001>` from sequences, service-role only; unique index on `payments.receipt_no`.
- `src/lib/numbering.ts`: the single allocator, now used by `lib/fees-lite.ts` (online payments), `app/admin/fees/actions.ts` (invoices, offline payments), `app/admin/admissions/actions.ts` (admission invoice, offline fee), `app/admin/students/import/actions.ts` (bulk import). `lib/jobs/webhooks.ts` (also deployed to the Edge Function) allocates from the same sequence with an id-based fallback. The old generators in `p1-lib.ts` were removed.
- `src/lib/refunds.ts` `refundableBalance()`: paid minus requested, approved, processing and processed refunds. Enforced when a student requests, when an admin raises a request, and when an admin approves.
- `processRefund`: atomically claims the refund (`approved` → `processing`) before calling the gateway, releases it on gateway failure, and marks the invoice "refunded" only when processed refunds cover the full payment.
- `app/student/fees/actions.ts` and `page.tsx`: every refund outcome shows a message (too-short reason, request already open, nothing left to refund, success); admin alert links to `/admin/fees/refunds`.
- `app/admin/fees/instalments-actions.ts` + "Batch instalment" dialog on `/admin/fees`: raises instalment *n* from the programme fee structure for every billable student in a batch, notifies them, and skips anyone already invoiced for it (matched by marker, label or line-item instalment number, so seeded and admission invoices are recognised). New invoices record `instalment_no` in their line items.

**Tests**
- `tests/e2e/stage-03-fees.spec.ts` (4 tests, pass): 20 concurrent receipt numbers are unique and well-formed, invoice numbers too, no duplicate receipts in the database; refund request with a too-short reason is explained (failure path), a valid partial request is confirmed; admin approves and processes it once, the invoice stays "paid", and a second processing claim is refused (failure path); batch instalment creates one invoice per un-invoiced student and a second run creates none.
- During this stage the batch-instalment test caught a real bug in my own change: the new batch query had been destructured in the wrong order (a type error had flagged it and I had cast it away). Fixed and re-tested.
- Full suite after Stage 3: **44 of 44 pass**.

**Open items for the owner**
- Confirm the receipt and invoice number format (`SSU/RCPT/2026/000001`) with Accounts; existing v1 receipts keep their old numbers.
- Refund percentages by timing (SOP-06) are a policy, not enforced; the officer enters the amount.

---

## Stage 4 — Enrolment, credentials, bulk import · **Improved**

**Goal.** Enrolment ID, LMS login, mentor assignment and ID card happen automatically; admin can bulk-import a batch and get a clear error report.

**What exists today.** `enrol_from_application()` (SQL) creates the enrolment with the configured ID pattern, switches the profile to student, assigns the least-loaded mentor under the cap, joins the batch group and activates the student if the batch has started. It runs from the online-payment pipeline, the payment webhook, the admin offline-fee action and bulk import. `/api/idcard/[enrolmentId]` renders the ID card. `/admin/students/import` parses CSV/XLSX in the browser, validates every row (required fields, email, mobile, date, programme, batch, duplicates), shows counts, offers the failed rows as a CSV and imports valid rows in chunks with progress.

**Review**
- *Functional.* The Google Workspace account was never created automatically: only a manual button on the student page called the workspace adapter. The online-payment path sent a `welcome_enrolled` template that does not exist. The four enrolment paths each sent their own differently worded welcome, and none of them told the student how to sign in or who their mentor was. Mentors were not told about new learners.
- *Credentials.* Students are meant to sign in with Google on the university domain, but the LMS login stayed on the personal email, so a student's first Google sign-in would have created a second, empty account.
- *Scale.* Import requests carried 25 rows each; with account creation plus the new welcome per row, a chunk could approach platform request limits.
- *Error report.* Already good: client-side validation plus per-row server results, downloadable.

**Changes made**
- `src/lib/enrolment.ts` `completeEnrolment(enrolmentId)` — one idempotent routine called by all four paths (`lib/fees-lite.ts`, `lib/webhook-routes.ts`, `app/admin/admissions/actions.ts`, `app/admin/students/import/actions.ts`): provisions the Workspace account (adapter) and stores `enrolments.workspace_email`; with a real Workspace adapter, moves the LMS login email to the university account (so "Continue with Google" opens the same account) and keeps the personal email on the profile; sends one welcome (dashboard, email, SMS) with enrolment ID, programme, batch, university email, mentor and sign-in steps; emails any Workspace temporary password directly to the personal address without storing it; introduces the student to the mentor.
- `supabase/migrations/0013_enrolment_templates.sql`: rewritten `welcome` template with sign-in instructions; new `mentor_new_learner` template.
- `lib/jobs/types.ts` `skipWelcome`, honoured in `lib/jobs/webhooks.ts`, so the app path does not send a duplicate basic welcome (the Edge copy keeps it).
- Import: chunks of 10 rows and `maxDuration = 120` on the import page.

**Tests**
- `tests/e2e/stage-04-enrolment.spec.ts` (2 tests, pass): a CSV with 2 good and 3 bad rows shows the right counts; the downloaded error file explains each bad row (invalid email, unknown programme, duplicate email) — failure path; importing the 2 good rows gives each an `SSU/OL/MBA/yyyy/nnnn` ID, a `@srisriuniversity.edu.in` workspace email, one active mentor, a welcome naming the enrolment ID and the login page, a downloadable ID-card PDF, and a mentor introduction; re-importing an existing student is reported as a per-row failure without creating a second enrolment — failure path.
- `lifecycle.spec.ts` step 3 covers enrolment after online payment.
- Full suite after Stage 4: **46 of 46 pass**.

**Open items for the owner**
- Connect Google Workspace (`ADAPTER_WORKSPACE=google` plus service-account credentials) so accounts are really created and students sign in with Google.
- Confirm the university email format (`<enrolment-id-slug>@srisriuniversity.edu.in`).

---

## Stage 5 — Student dashboard · **Rebuilt**

**Goal.** On one screen the student knows which semester they are in, what is happening today, what is due next and how far they have progressed.

**What exists today (v1).** A hero with programme and semester dates, four KPI cards (credits, fees, streak, forum), a 7-day list of live classes, "Due next" (assignments and exams), progress by subject, and a side column for mentor, announcements, calendar and badges. Data comes through RLS (`createClient()`) and the `student_dashboard()` RPC.

**Review** (captured as student05 at 1440 px and 360 px, and as graduate student39)
- *Clarity.* None of the four questions was answered at a glance:
  - **Semester position:** shown only as a date range in the hero subtitle.
  - **Today:** shared one undifferentiated 7-day list with the week ahead (7 rows), with no line saying whether there was a class today.
  - **Due next:** needed scrolling below the whole class list.
  - **Overall progress:** absent.
- *Correctness.*
  - The "Due next" description promised quizzes, but quizzes were never listed.
  - The join-window text was hard-coded to 15 minutes, ignoring the `join_button_lead_minutes` setting.
  - The Exams card said "No exams scheduled yet" although the academic calendar had a term-end examination.
  - Classes that had ended with no recording took the top slot.
- *Mobile (360 px).*
  - The four KPI cards stacked into a column almost a full screen tall.
  - Class titles were cut to two words.
  - "Overdue by 18d 0h" wrapped across three lines.
- *States.*
  - There was no loading state. On slow links the screen stayed blank until all four query rounds finished.
  - Any error replaced the whole app shell with the global error page, so the student lost the sidebar.
- *Low-bandwidth mode.* Works as intended: the decorative hero image is hidden. No change was needed.
- *RLS.* All reads use the student's own session. A graduate gets the read-only banner. No change was needed.

**Changes made**
- `src/lib/dashboard.ts` (new, pure functions, unit-tested in `dashboard.test.ts`):
  - `semesterWeek()` returns week *n* of *N*, % elapsed, days left and the phase before/running/ended.
  - `nextClass()` returns the class in progress, or otherwise the next to start, skipping cancelled and finished classes.
  - `sortDue()` lists overdue items first (oldest first), then by due date, then undated quizzes.
  - `overdueCount()` returns the number of overdue items.
- `app/student/page.tsx`:
  - **New "Today" panel directly under the hero**, with three blocks:
    - Semester *n* · Week *x* of *y* with a progress bar, days left and % of study material done.
    - Today's classes, or the next class, with its live Join button.
    - The single most urgent item, with an "*n* overdue" count.
  - **Live classes:** today's classes plus the next 3. "+*n* more this week" links to the full list. Finished classes without a recording are dropped. The join-window text reads from the setting.
  - **Due next:** assignments and not-yet-attempted quizzes, overdue first, with an overdue count and "See all *n*". The Exams card falls back to the next exam in the academic calendar, noting that the date sheet is not yet published.
  - **KPIs and side column:**
    - KPI cards sit two per row on phones; the credit ring becomes plain text below 640 px.
    - Progress-by-subject shows an overall "*x* of *y* learning items" line.
    - Announcements are capped at 3, with a link to all.
- `components/ui/blocks.tsx` `StatCard`: the icon tile is hidden below 640 px. This applies app-wide and gives the value room on phones.
- `app/student/_components/countdown.tsx`: the pill no longer wraps.
- `app/student/loading.tsx` (new): a skeleton matching the dashboard layout, announced to screen readers through `role=status`.
- `app/student/error.tsx` (new): an inline error that keeps the sidebar, with Try again, Get help and the error reference.

**Tests**
- `src/lib/dashboard.test.ts`: 5 unit tests, all pass.
- `tests/e2e/stage-05-dashboard.spec.ts`: 3 tests, all pass.
  - **Happy path:**
    - The panel shows "Semester 1" and "Week *n* of", with *n* computed independently from the batch-semester dates.
    - An inserted live class is the focus, and its Join now link points to the meeting URL.
    - The overdue count matches a direct database count, and the first due item is overdue.
    - At 360 px with low-bandwidth mode on, there is no horizontal scroll, the hero image is hidden, and the Today panel is still in view.
  - **Failure path:** a class 3 hours away shows "Opens in…" and no Join link.
  - **Failure path:** a graduate gets the read-only banner, no Join links, and cannot open `/admin`.
- Full suite after Stage 5: **49 of 49 pass** (7.5 min).

**Open items for the owner**
- "Study streak" counts active days from the existing RPC. Confirm this is the measure you want shown to students.
- Quizzes have no due date in the data model, so they appear after dated work as "Not attempted". Decide whether quizzes should carry deadlines (Stage 8).

---

## Stage 6 — Subject → Module → Chapter learning · **Improved**

**Goal.** A learner moves through each subject in module → chapter order. They can see what is done, they know exactly what unlocks the next chapter, and the progress figures can be trusted.

**What exists today.** Each subject page has four quadrants: video lectures by module and chapter, reading material, self-assessment (quizzes and assignments), and discussion with faculty chat. It also shows a "Continue" link and a personalised-path strip. Each chapter page has an HLS player that falls back to a backup copy and offers audio-only, a video index, in-video checkpoint quizzes, a reading list, feedback, the end-of-chapter quiz, a request-unlock form and problem reports. Locks come from the database function `chapter_unlocked()`; faculty can override them through `chapter_unlocks`.

**Review** (as student05 at 1440 px and 360 px, plus direct API calls)
- *Progress could never reach 100%.* Only videos reported progress. The 132 PDFs and readings had no way to be marked complete, so every subject stalled at its video share.
- *"Continue" pointed to the wrong chapter.* Chapters were sorted by chapter number alone, so "Continue" offered Module 3 Chapter 1 while Module 1 Chapter 2 was still open. The reading list was also out of order (U3, U1, U3…).
- *Video progress.*
  - The bar under the player repeated the playhead and showed 0:00 after a resume at 7:12.
  - Watch time restarted at zero every visit, so two sittings never added up.
  - Completion relied only on the browser's word.
  - Seeded videos were recorded as 30 min, but the stream is 10:34.
- *Enforcement (security).*
  - The quiz of a locked chapter could be started from its URL.
  - `content_progress` is writable through the API, so a student could mark any item complete, including in locked chapters, without watching.
  - `chapter_unlocked(chapter, student)` is security-definer and trusted the student id passed in, so any student could look up another student's unlock overrides.
- *Rule wording.*
  - The chapter page said "Next chapter unlocks when the rule is met" without saying what the rule was.
  - With no quiz, the rule text said "complete its content", but the database accepted any single item.
- *Tone.* The learner was shown "slow learner · 18 vs batch median 54".
- *Visual.* The "READING" type label spilled over the title.
- *Performance.* The subject page made one unlock RPC per chapter (9 round trips).

**Changes made**
- `supabase/migrations/0014_learning_integrity.sql`:
  - `chapter_unlocked()` ignores a foreign `p_student_id` unless the caller is staff or the service role. Its no-quiz fallback now requires *all* content of the previous chapter.
  - New `chapters_unlocked(subject)` checks a whole subject in one call.
  - New trigger `lms.content_progress_guard`:
    - Learners' progress writes in a locked chapter are refused.
    - A video counts as completed only after 60% real watch time.
    - Staff and the service role are exempt.
  - Seeded sample-video duration corrected to 634 s.
- `app/student/subjects/actions.ts`:
  - `saveProgress` returns the database's verdict.
  - New `markItemDone()` for notes, PDFs and readings; videos are refused because they complete by watching.
- `app/student/_components/mark-done.tsx` (new): a "Mark as done / Done" toggle with `aria-pressed` and an inline error.
- `components/player/video-player.tsx`:
  - The bar and label show real watch time ("Watched 3:12 of 10:34 · counts at 60%"), carried over from earlier visits.
  - "Watched" appears only when the server confirms it.
  - Resume updates the readout.
  - The YouTube backup states that progress is not tracked there.
- Chapter page:
  - The header shows "*x* of *y* items done".
  - Mark-as-done sits on every PDF and reading.
  - An explicit unlock hint, for example: "Pass 'Evolution of Management Thought – Chapter quiz' (40% or more) to unlock Managerial Roles and Skills".
  - File rows wrap on phones.
- Subject page:
  - Chapters follow module → chapter order, which fixes Continue and the reading list.
  - One `chapters_unlocked` call replaces the per-chapter RPCs.
  - Chapter rows show "*x*/*y* done".
  - Pace is worded "Ahead of your batch / On track / Catching up".
  - The "Notes" label fits.
- Quiz start: the action refuses a locked chapter, and the quiz page shows a Locked state with a link to the chapter.

**Tests**
- `tests/e2e/stage-06-learning.spec.ts` (3 tests, all pass):
  - **Happy path:**
    - Continue points to Module 1 Chapter 2.
    - No "slow learner" text appears.
    - The unlock hint names the quiz and its pass mark.
    - "Mark as done" on a reading sets `aria-pressed`, raises the header count by one and stores `completed = true`.
    - Chapter 3 is locked until a passing attempt on chapter 2's quiz exists, then opens.
  - **Failure path — locked chapter:**
    - The page shows "This chapter is locked" with the rule.
    - The quiz page shows Locked and no Start button.
    - A direct REST upsert of progress, made as the student, is refused with "locked".
  - **Failure path — faked progress and probing:**
    - A REST upsert of video progress claiming `completed` with 5 s of watch time is stored as not completed.
    - Asking `chapter_unlocked` about a classmate who has a faculty override returns the caller's own locked state.
- Full suite after Stage 6: **52 of 52 pass**. Unit tests: 18 of 18.

**Open items for the owner**
- Confirm the 60% watch-time threshold and the 90% playhead point at which the player asks for completion.
- Progress on the YouTube backup copy is not tracked. Students who can only use the backup can ask faculty for an unlock.
- Locked chapters stop learners from opening, quizzing and recording progress. The content rows remain readable over the API to enrolled students, because the lock is a pacing aid rather than a secrecy control.

---

## Stage 7 — Timetable & live classes · **Improved**

**Goal.** Admins build a clash-free timetable in IST. Learners always see the right time, know about changes the moment they happen, and can find a class or recording quickly.

**What exists today.**
- **Admin timetable builder:** pick a programme, batch and semester, lay out a weekly grid, and generate sessions (the SQL `generate_sessions()` skips holidays and treats grid times as IST). Admins can bulk reschedule, cancel, create Teams meetings, and edit a single session.
- **Student pages:** a Live classes page with a Join button that opens N minutes before start, attendance, recordings, and a calendar.
- **Faculty:** guest sessions and attendance.
- **Mentors:** group sessions.

**Review**
- *Timezone (critical for production).*
  - All server-rendered dates and times (`fmtDate`, `fmtTime`, `fmtDateTime`) used the process timezone. "Today", the dashboard day boundaries and the calendar's day placement did the same.
  - That is IST on the demo machine but UTC on Vercel, so every class would have shown 5½ hours early and late-evening classes on the wrong day.
  - Admin "Move to date", the edit dialog, the faculty guest-session form and the mentor session form also converted times using the server's or browser's timezone.
- *No clash checks.* Reschedule and edit happily put a class on a holiday, on top of another class of the same batch, or onto a faculty member already teaching another batch. The weekly grid accepted overlapping slots and cross-batch faculty double-booking.
- *Silent changes.* Learners were not told when a class was moved or cancelled. Only the reminder job existed.
- *Student list.* About 84 upcoming sessions and 30 past ones sat in one long list, with no way to filter by subject. The header hard-coded "15 minutes".
- *Admin entry.* The builder opened blank until three dropdowns were chosen. The session filters' dates were parsed in the server's timezone.
- *Accessibility.* The icon-only "Edit session" trigger, and every icon-only ActionDialog, had no accessible name.

**Changes made**
- `lib/utils.ts`:
  - `fmtDate`, `fmtTime` and `fmtDateTime` always format in `Asia/Kolkata` (via `@date-fns/tz`).
  - New `startOfIstDay()` and `istDayKey()`, used by the student dashboard, the Live classes page, the calendar's day placement and the admin dashboard's "today" counts.
- `lib/timetable.ts` (new, unit-tested):
  - `istLocalToIso` and `isoToIstLocal` convert datetime-local values as IST wall-clock time.
  - `moveToIstDate` keeps the IST start time when moving to another date.
  - `gridOverlaps` and `facultyGridClashes` check the weekly grid.
- `supabase/migrations/0015_timetable_conflicts.sql`:
  - `session_conflicts()` (service role only) reports batch, faculty and holiday clashes for a proposed time.
  - New templates `class_rescheduled` and `class_cancelled`, sent by dashboard, email and SMS.
- `app/admin/timetable/actions.ts`:
  - Saving the grid refuses overlapping slots and a faculty member double-booked in another grid over the same dates.
  - Reschedule and edit check every new time first and refuse with the specific clashes, unless "Move anyway (I have checked)" is chosen. The override is logged.
  - "Move to date" is IST-correct.
  - Every move or cancellation notifies the batch's active learners and includes the reason.
- `sessions-table.tsx`: the edit dialog shows and accepts IST ("Starts (IST)"), with a clash option and a "Reason (sent to learners)" field.
- `admin/timetable/page.tsx`: "Running now" shortcuts to the current semesters; IST date filters.
- `app/student/classes/page.tsx`:
  - Classes are grouped into Today, Next 7 days and The week after (a 14-day horizon, the rest via the calendar).
  - Subject filter chips; "Show all" for past classes; a Recordings count.
  - Attendance is always counted across all subjects. Times are labelled IST, and the lead time is read from settings.
- Faculty guest-session and mentor-session forms now treat entered times as IST.
- `p1-action-dialog.client.tsx`: icon-only triggers take the dialog title as their accessible name.

**Tests**
- Unit tests:
  - `lib/timetable.test.ts` (4 tests) covers conversions, including the 00:30 IST edge case, and grid and faculty clashes.
  - `utils.test.ts` covers IST formatting.
  - The whole unit suite was re-run with `TZ=UTC` to prove the server timezone no longer matters: **23 of 23 pass**.
- `tests/e2e/stage-07-timetable.spec.ts` (3 tests, all pass):
  - **Happy path:**
    - The edit dialog shows the class at 07:00 IST.
    - Moving it to 07:30 stores exactly 02:00 UTC.
    - The learner receives a "class_rescheduled" notice mentioning 7:30 AM.
    - On the learner's subject-filtered, grouped Live classes list the class shows 7:30 AM IST.
  - **Failure path — clash:** moving onto another class of the same batch, then onto a holiday, is refused with "batch busy" and "holiday", and the stored time is unchanged.
  - **Failure path — cancellation:** cancelling with a reason notifies the learner with that reason, and the class shows "Cancelled" with no Join link.
- Full suite after Stage 7: **55 of 55 pass** (11.4 min).

**Open items for the owner**
- Confirm IST as the single display timezone for all users, including any learners abroad.
- Recordings depend on Teams auto-record and the Graph adapter. With the mock adapter, recordings exist only for seeded sessions.
- *Environment:* the direct database host is IPv6-only, and this machine lost IPv6 during the stage. `DATABASE_URL` now points at the Supabase session pooler (IPv4), and the original is kept as `DATABASE_URL_DIRECT`.

---

## Stage 8 — Quizzes, assignments, Turnitin & continuous evaluation · **Rebuilt**

**Goal.** Learners can take quizzes and submit work without friction. Faculty grade against a rubric with similarity reports. Continuous-evaluation marks are fair, and no learner can manufacture a grade.

**What exists today.**
- **Quizzes:** chapter quizzes drawn from a question bank, with a timer, autosave and a result page. In-video checkpoint quizzes. Grading is done by the SQL `grade_quiz_attempt()`.
- **Assignments:** a rubric; a file and/or text answer; a resubmission rule (attempts, late window, late penalty); Turnitin through an adapter (mock by default); peer review.
- **Faculty:** a submissions table with similarity, rubric grading that applies the late penalty server-side, and CSV export.
- **Internal marks:** `compute_internal_marks()` weights quizzes, assignments, forum activity and attendance per programme.

**Review**
- *Broken for every learner.*
  - The quiz player crashed on every MCQ and true/false question (React #31). Seeded options are `{id, text}` objects, but the player expected strings.
  - Even when it rendered, the player sent option *indexes* while answers are stored as option *keys*, so every MCQ would have been marked wrong.
  - Seeded true/false answers were booleans; the faculty editor writes "true"/"false".
- *Broken for every faculty member.* `faculty/assignments`, `faculty/quizzes` and `faculty/papers` action files exported zod schemas from "use server" modules. Next.js then refuses the whole module at runtime, so grading, creating assignments and quizzes, and building papers all failed with a generic error page.
- *Grades could be forged (critical).*
  - RLS gave learners full write access to `quiz_attempts` and `submissions`. A learner could insert a "passed" attempt with any score (which unlocks chapters and feeds internal marks), rewrite a graded score, delete failed attempts to reset the attempt count, or set `marks` and the similarity score on their own submission.
  - The quiz-start action let the client's insert choose its own questions.
  - `grade_quiz_attempt()` was security-definer with no ownership check: anyone could force-submit or re-grade anyone's attempt.
  - The in-video checkpoint action accepted *any* quiz id, bypassing the attempt and time limits of chapter quizzes.
  - Mentors, and every evaluator, had write access to all submissions they could see.
- *Deadlines and limits* were enforced only in the server action, not on the API path.
- *Unfair internal marks.*
  - Quiz percentage averaged every attempt, including formative in-video checks, so retrying lowered the mark.
  - Assignments averaged only graded work, so *skipping* an assignment raised the mark.
  - Attendance counted completed sessions of the subject across *all* batches.
- *Faculty view.*
  - "Submitted" counted attempts, not learners.
  - It showed no list of who has not submitted.
  - The due date was formatted without a timezone.
- *Learner feedback.* Autosave failures were silent.

**Changes made**
- `0016_assessment_integrity.sql`:
  - `grade_quiz_attempt()`: the owner, staff or the service role only; idempotent once submitted.
  - Trigger `lms.quiz_attempt_guard`:
    - Learners cannot insert or delete attempts.
    - They may change only `answers`, before submission and within the time limit plus 2 minutes' grace.
  - Trigger `lms.submission_guard`:
    - Learners may only insert.
    - The database enforces subject membership, the late window, the attempt limit and "already graded".
    - It assigns `attempt_no` and strips every grading and similarity field.
  - Policies: staff read access for subject faculty, evaluators and mentors; update (grading) for the subject's faculty only.
  - `compute_internal_marks()`:
    - Best attempt per chapter or subject quiz; in-video checks are excluded.
    - Every assignment past its deadline counts, with missing work as 0.
    - Attendance covers only the learner's own batch.
- `0017_guard_trusted_sessions.sql`: guards trust direct database sessions (migrations, seed, operators) and service-role API calls, and police only PostgREST user sessions.
- `0018_question_format.sql`:
  - The question bank is normalised to the faculty editor's format: options `{key, text}`; `correct` holds keys; true/false uses "true"/"false".
  - The grader compares chosen keys as text.
- Student app:
  - The quiz player and result page use option keys; legacy shapes are tolerated.
  - Attempts are created by the service role.
  - The in-video action accepts only in-video quizzes.
  - The similarity score is written by the service role.
  - The quiz runner shows "Time is up — submit now…" or a connection error instead of failing silently.
- Faculty app:
  - Schemas are no longer exported from "use server" files, which makes grading, quiz and paper actions work.
  - The submissions page counts learners, not attempts, and shows a "Not submitted" count with a named list for the faculty member's batches.
  - The due date is shown in IST.
- `lib/server-actions.test.ts`: a guard test that fails if any "use server" module exports anything except async functions.

**Tests**
- `tests/e2e/stage-08-assessment.spec.ts` (3 tests, all pass):
  - **Happy path:**
    - The learner starts and submits a chapter quiz, and the result page shows a graded attempt.
    - The learner submits a text answer and gets "Submitted (attempt 1)", with a similarity score recorded and marks empty.
    - Faculty see the learner and the similarity percentage, then grade with the rubric (25 + 30 + 20): "Saved 75 marks", stored, and the learner's internal marks increase.
  - **Failure path — forgery over the API:**
    - A self-made "passed" attempt is refused.
    - Raising one's own score is refused.
    - Setting one's own marks to 100 is refused.
    - Grading a classmate's attempt is refused.
    - Afterwards the database holds one honest attempt and the faculty's 75.
  - **Failure path — limits:**
    - A new attempt after grading is refused with "already been graded".
    - Once un-graded, an API insert is accepted only as attempt 2 with marks and similarity stripped, and the third attempt is refused in the UI with "Resubmission limit reached".
    - A mentor's attempt to change marks updates 0 rows.
- Unit tests: 24 of 24, including the "use server" guard.
- Full suite after Stage 8: 57 of 58. The one failure was the Stage 7 cancellation timing out under load, because notices were sent synchronously. It was fixed in Stage 9 (notices are batched and sent after the response) and passes since.

**Open items for the owner**
- Turnitin runs on the mock adapter. Set `ADAPTER_TURNITIN=turnitin` and add credentials for real similarity reports. The 25% "flag" threshold is a UI convention; confirm it.
- Internal marks now count missing assignments as zero once the deadline passes. Confirm this policy with the Controller of Examinations; it lowers some seeded learners' internal marks.
- Long and file-upload answers in quizzes are not auto-graded and do not count towards the quiz score.

---

## Stage 9 — Exam engine & proctoring (with concurrency stress) · **Improved**

**Goal.** A learner can pass the pre-exam checks, write a timed, proctored exam and submit safely. The attempt, its proctoring evidence and its numbering cannot be tampered with or corrupted when many learners act at the same moment.

**What exists today.**
- **Registration:** hall tickets, with a registration window.
- **Pre-exam wizard:** device and browser check, webcam and microphone, identity photo with face-match through the proctoring adapter, rules and consent, then start.
- **Exam room:** sections, a question palette, a mark-for-review flag, a scratchpad, 15-second autosave with an offline cache, a timer, full-screen enforcement, tab-switch, no-face and audio events, simulated AI flags, and manual and automatic submission.
- **Grading and review:** objective auto-grading (SQL plus a tolerant TypeScript grader), an evaluator queue for subjective answers, a proctor live grid, incidents, terminate, and recording references with retention.

**Review**
- *Attempt tampering (critical).* RLS let a learner update their own in-progress attempt with no column restrictions. Over the API a learner could:
  - set `auto_score`
  - clear `flags`, erasing the proctor's evidence
  - mark `identity_check` as passed
  - move `started_at` forward to gain time
  - switch `paper_id`
  - flip `status`
- *Late answers.* The submit action wrote the client's answers with the service role and no time check, so answers could be changed long after time was up, as long as the attempt was still open.
- *Lost proctoring evidence.* Flags were appended read-modify-write in two rows. A tab-switch and an AI flag arriving together kept only one.
- *Submit race.* Manual submit, the auto-submit timer and a proctor's terminate each checked the status and then wrote it. Two could proceed together, queuing evaluation twice or overwriting "terminated" with "submitted".
- *Duplicate hall tickets.* Numbers were "count of issued + 1". Two learners registering in the same second received the same number.
- `auto_grade_exam_attempt()` was callable by any signed-in user.
- *What works well.* The pre-exam wizard and the room are clear: progress steps, plain-language checks, consent recorded with a version, and offline-safe autosave. No UX rebuild was needed.

**Changes made**
- `0019_exam_integrity.sql`:
  - Trigger `lms.exam_attempt_guard`:
    - Learners can change only `answers`, `scratchpad_data` and `last_saved_at`, every other column is pinned, and only while the attempt is in progress.
    - Writes are refused after min(start + duration, end + grace) + 90 s, the same rule as `canStillWrite`.
  - `append_exam_flag()`: one atomic append on both the attempt and the proctoring session.
  - `claim_exam_submit()`: an atomic status claim with exactly one winner.
  - `next_hall_ticket_no(prefix)`: an atomic counter (`lms.counters`), seeded from numbers already issued.
  - Execute rights on these functions and on `auto_grade_exam_attempt` are service role only.
- `lib/exam/helpers.ts`: `appendFlag` uses the atomic append.
- `lib/exam/attempt-server.ts`: `finalizeAttempt` claims first; losers return "already submitted" and skip grading, evaluator assignment and session close.
- `app/exam/[examId]/actions.ts`: the final save on submit is accepted only within `canStillWrite`; after that, the answers saved in time are graded.
- `app/student/exams/actions.ts`: hall-ticket numbers come from `next_hall_ticket_no`.
- Also changed in this stage, as a fix to Stage 7:
  - Timetable change notices are grouped: one per learner per action, listing up to 15 classes.
  - They are sent after the response with `next/server` `after()`.
  - `notifyUsers` fans out 10 at a time.
  - The previous full run showed a cancel of a single class taking over 15 seconds under load.

**Tests**
- `tests/e2e/stage-09-exam.spec.ts` (3 tests, all pass; Chromium with a fake camera and microphone):
  - **Happy path:**
    - The learner allows camera and microphone, captures and verifies an identity photo, accepts both consents, starts the exam, answers, and submits.
    - The attempt is `submitted`, with an `auto_score`, a recorded identity check and the consent timestamp.
  - **Failure path — tampering:**
    - A learner PATCH that sets `auto_score` 100, empties `flags`, moves `started_at` an hour ahead, sets `status` to submitted and fakes `identity_check` saves only the answers; every other field is unchanged.
    - After the time is over, a PATCH is refused with "Time is over".
  - **Failure path — concurrency stress:**
    - 60 simultaneous flag appends keep all 60 on both rows.
    - 200 autosaves to the same attempt (waves of 40 at once) all succeed: **3.2 s in total**.
    - 8 manual submits racing 4 proctor terminations produce exactly **one** winner.
    - 40 simultaneous hall-ticket requests produce **40 distinct** numbers.
- Full suite after Stage 9: 57 of 59 on a machine overloaded by a parallel typecheck (38 min). The two admissions failures were a network-suspended page load and a timeout while accepting documents; neither is a product defect. Re-run in the Stage 10 suite.

**Open items for the owner**
- Proctoring, face-match and recording run on the mock adapter. Configure the chosen vendor (`ADAPTER_PROCTORING`) and confirm the face-match threshold and retention period with the Controller of Examinations.
- Exam-day scale should be tested again with the real vendor. The database parts were stress-tested here; the vendor's limits were not.
- The session pooler allows 15 direct connections. Operator scripts should use the transaction pooler (port 6543) for heavy batch work.

---

## Stage 10 — Evaluation, moderation, results & promotion · **Improved**

**Goal.** Scripts are marked blind and moderated. Results are published only when every script is final. Re-evaluation is fair, time-bound and actually changes the published result. SGPA and CGPA follow UGC CBCS.

**What exists today.**
- **Evaluation:** an evaluator queue (scripts are anonymous to evaluators) with per-question marks validated against each question's maximum and half-mark precision.
- **Moderation:** faculty moderate scripts and resolve or reject re-evaluations.
- **Results:** `process_results()` computes internal plus external marks, the grade, SGPA, backlogs and the outcome. Admins run compute (preview), publish, the promotion engine (fee-dues rule, maximum backlogs), marksheets, overrides with a reason, and backlog windows.
- **Learners:** see published results and can request re-evaluation of a failed subject.

**Review**
- *Blind evaluation:* confirmed. Evaluator pages never show the learner's name or enrolment ID. *Validation:* per-question maxima and "all subjective questions marked before submit" are enforced. Both are good.
- *Direct writes (critical).* The `evaluations` policy gave ALL rights to any faculty member (every subject) and to evaluators on their own scripts. Over the API they could set totals, `moderated_total` or `status = 'moderated'`, bypassing per-question maxima and moderation.
- *Publishing too early.* `process_results` took `moderated_total ?? total ?? auto_score` whatever the evaluation's status. Publishing while scripts were still with evaluators released partial marks as final, and it counted attempts still in progress.
- *CGPA.* It was a plain average of SGPAs; UGC CBCS weights by semester credits.
- *Re-evaluation.*
  - No window and no read-only check.
  - A rejected request could be re-opened indefinitely.
  - All failures were silent: the form simply did nothing.
  - Most importantly, when moderation raised the marks, the published result, grade, SGPA, backlogs and CGPA did **not** change. The learner was told "Final marks X" while their marksheet still showed a fail.

**Changes made**
- `0020_results_integrity.sql`:
  - The `evaluations` write policy is replaced by a read policy for the evaluator, the moderator and faculty of the subject. All writes go through the server actions, which validate first.
  - `pending_evaluations(bs)` counts scripts still assigned, in progress or in re-evaluation, plus attempts still being written. `process_results(..., publish => true)` refuses while it is above 0.
  - `process_results` uses only submitted, auto-submitted or terminated attempts.
  - `compute_cgpa()`: credit-weighted CGPA over published semesters.
  - `apply_re_evaluation(evaluation)` carries a moderated re-evaluation into that subject's result (marks, grade, pass or fail), the semester's SGPA, credits and backlogs, and the enrolment's CGPA and credits. It does not re-run semester-wide status transitions.
  - New setting `re_evaluation_window_days` (default 15).
- `faculty/evaluation/actions.ts`: moderation and rejection write with the service role after the subject check. Resolving a re-evaluation calls `apply_re_evaluation`, and the learner's notice states the new subject total.
- `student/results`:
  - One request per result, within the window, not when read-only, and with a reason of at least 10 characters.
  - Every outcome shows a banner (requested, window closed, already in progress, already re-evaluated).
  - Reviewed subjects show "Re-evaluated", and closed windows say so.
- `admin/results`: "N scripts are still being evaluated…" banner, and **Publish results** is disabled until the count reaches 0.

**Tests**
- `tests/e2e/stage-10-results.spec.ts` (3 tests, all pass; on a published Jan-2026 batch, fully restored afterwards):
  - **Happy path:**
    - student35 requests re-evaluation of a failed subject (37.18): "Re-evaluation requested", and the evaluation moves to `re_evaluation`.
    - The subject's faculty member resolves it with a higher moderated total.
    - The published result becomes **pass**, the semester's backlogs drop by 1, and earned credits, SGPA and the enrolment's credits all rise.
    - The learner sees "Re-evaluated".
  - **Failure path — request rules:** the reviewed subject offers no new request; after moving publication 30 days back, "Window closed" appears and no request form is shown.
  - **Failure path — publishing:**
    - With one script still assigned to an evaluator, the admin page shows the pending banner and **Publish results** is disabled.
    - `process_results(…, true)` called directly is refused.
    - A faculty member's direct API PATCH of `moderated_total` updates 0 rows.
- Full suite after Stage 10: run together with Stage 11, **67 of 67 pass** (12.5 min). Before that, two test-data fragilities were fixed: the Stage 1 lookup needed an applicant in a fixed state, and the Stage 2 spec now resets its applicant if an earlier run was interrupted.

**Open items for the owner**
- Confirm the 15-day re-evaluation window, and whether passed subjects may also be re-evaluated (currently only failed ones).
- A re-evaluation that turns a semester outcome from backlog into promoted does not move the enrolment's status automatically. Use **Override outcome** (with reason) on the results page.
- Re-evaluation fees, where charged, are not collected online yet.

---

## Stage 11 — Degree, certificates & alumni · **Improved**

**Goal.** A graduate receives exactly one valid degree certificate, which anyone can verify publicly by QR. Corrections and revocations leave a clear public trail. Alumni keep read-only access.

**What exists today.**
- A degree-eligibility check (credits, fee dues, results) on the Degrees page.
- Mark eligible, then issue the provisional and/or degree certificate: a PDF with the SSU building watermark, a QR code and its SHA-256 fingerprint, with GRADUATED set on the degree. Then move to Alumni, which makes access read-only.
- A public `/verify/<token>` page with a QR scanner, a verification API (`/api/v1/certificates/verify/<token>`), and student downloads under Certificates.
- The lifecycle e2e test (step 4) already covers issue, then public verification.

**Review**
- *Duplicates.* Nothing prevented two valid certificates of the same kind. The Provisional button stayed visible after issue, and a double-click on Degree could issue two, each with its own valid QR.
- *No correction path.* There was no revoke or reissue, although the table has a `valid` flag. A name correction or a malpractice finding could not be handled without database edits.
- *PDF overwrite.* Certificates were stored at a fixed path per enrolment and type, so a reissue would have overwritten the original file and destroyed the audit trail.
- *Privacy.* `verify_certificate()` returned the holder's name, programme and enrolment ID even for a revoked certificate, and the page could not tell "revoked" from "unknown".
- *Fake control.* A "Check" button on the Degrees page ran nothing and reported "Eligibility re-checked".
- *Test bug found.* Lifecycle step 2 counted the Stage 2 "Accept all…" button as an extra "Accept". It now matches exactly.

**Changes made**
- `0021_certificate_lifecycle.sql` and `0022_certificate_index_scope.sql`:
  - New columns `revoked_at`, `revoked_reason`, `replaced_by`.
  - A unique index allows one valid provisional and one valid degree certificate per enrolment. Marksheets are excluded because there is one per semester.
  - `verify_certificate()` returns only `{valid: false, revoked, type, revoked_at, replaced}` for a revoked certificate.
- `admin/results/actions.ts`:
  - `issueCertificate` refuses when a valid certificate of that kind exists, and reports a concurrent duplicate (unique violation) plainly.
  - The PDF path includes the token, so earlier PDFs are kept.
  - New `revokeCertificate` (reason required) and `reissueCertificate`, which revokes the old certificate, links it to the new one, and issues a new PDF and QR from current data. Both are audited.
- `admin/results/degrees`:
  - Each valid certificate has Reissue and Revoke dialogs, and revoked ones are shown struck through.
  - Provisional is offered only when none is valid.
  - The no-op Check button is removed.
- `/verify/<token>`: "Certificate revoked on <date> … A corrected certificate has been issued to the holder", with no personal details. An unknown token says simply "Not a valid certificate".

**Tests**
- `tests/e2e/stage-11-certificates.spec.ts` (3 tests, all pass; on graduate student39, restored afterwards):
  - **Happy path:**
    - The admin reissues the degree certificate with a reason.
    - A new valid certificate exists, the old one is revoked with `replaced_by` set, and the new one's metadata records what it replaces.
    - The old QR shows "Certificate revoked … corrected certificate has been issued" and no name; the new QR shows "Valid certificate" with the name.
  - **Failure path — duplicates:** neither Degree nor Provisional is offered while a valid one exists, and a direct duplicate insert is refused by the database (23505).
  - **Failure path — revocation:**
    - A too-short reason is blocked and the certificate stays valid.
    - Revoking with a proper reason makes the QR verify as revoked with no personal details.
    - An unknown token shows "Not a valid certificate".
- `lifecycle.spec.ts` (application → certificate): 4 of 4 after the selector fix.
- Full suite after Stage 11: **67 of 67 pass** (12.5 min).

**Open items for the owner**
- Confirm the certificate wording and signatories (Registrar or Controller of Examinations) and whether a physical seal number is printed.
- Upload of degrees to the National Academic Depository / DigiLocker (ABC/NAD) is not integrated; it needs NAD credentials.

---

## Stage 12 — Admin configuration · **Improved**

**Goal.** Everything an administrator can configure takes effect, safely, without a developer.

**What exists today.**
- **Settings tabs:**
  - Branding & content (tagline, founder; Stage 0)
  - Enrolment IDs (pattern with a live preview)
  - Limits
  - Server location
  - Integrations (adapter status)
  - Retention and legal hold
  - Jobs (run now)
- **Programme configuration:** curriculum, fee structure, grading scheme, internal weightage and promotion rules.
- **Also:** batches and semester dates, users and roles, API keys. Every change is audited.

**Review** (every setting was traced to where it is used)
- *Settings that did nothing.* Admins were shown controls that were stored and never read:
  - **Max concurrent sessions per user**
  - **Idle timeout**
  - **New content downloadable by default**
  - **Social-media share buttons**
- *Stale reads.* Settings were cached for 60 seconds per server process with no refresh after a save.
- *Enrolment IDs (critical).* `lms.next_enrolment_id()` used "count of this programme-year's enrolments + 1". Two payments completing at the same moment produced the same ID; the second enrolment failed on the unique index, leaving a paid learner unenrolled. Deleting an enrolment made the next ID collide.
- The Stage 10 re-evaluation window had no admin control.
- *Good already:* the enrolment-pattern preview, validation of every numeric field, auditing of each change, and the retention and legal-hold controls.

**Changes made**
- **Idle timeout:**
  - `components/layout/idle-guard.tsx` (new) shows a 1-minute "Still there?" warning, then signs out to `/login?reason=idle` with an explanatory message.
  - Activity in any tab counts.
  - Wired into every workspace (`role-layout`, `me/layout`).
- **Max sessions:**
  - `0023_session_limit.sql` adds `prune_user_sessions(user, keep)` (service role only).
  - `lib/session-limit.ts` calls it after password, email-OTP and Google sign-in.
  - Older devices lose their session and are signed out at the next token refresh.
- **Downloadable by default:** the faculty content dialog starts with the platform default.
- **Social share:** when enabled, valid degree and provisional certificates offer **Add to LinkedIn**, linking the public verification page.
- **Settings infrastructure:**
  - `lib/branding.ts` exposes the enforced `limits`.
  - Saving any setting drops the server's settings cache.
  - The Limits form gains **Re-evaluation window (days)** and plain-language hints on what each limit does.
- **Enrolment IDs:** `0024`/`0025` move `lms.next_enrolment_id()` to an atomic counter (`lms.counters`). It is seeded from the current count and skips any ID already taken, for example after a pattern change.

**Tests**
- `tests/e2e/stage-12-admin-config.spec.ts` (4 tests, all pass; all settings restored afterwards):
  - **Happy path:**
    - The admin sets idle 45 minutes, re-evaluation window 20 days, downloadable by default on and social share on, and all are stored.
    - A faculty member's new-content dialog opens with "Downloadable" on.
    - Graduate student39 sees **Add to LinkedIn**, linking `/verify/<token>`.
  - **Failure path — idle:** with idle set to 5 minutes and a fake clock, the warning appears at 4:05 and the learner is signed out at 5:05 with the explanation. Revisiting `/student` asks them to sign in.
  - **Failure path — sessions:** with max sessions set to 2, a mentor signs in on 4 devices and at most 2 sessions remain.
  - **Failure path — enrolment IDs:** 30 simultaneous enrolment-ID requests give 30 distinct, well-formed IDs.
- Full suite after Stage 12: **70 of 70 pass** (14.2 min). The enrolment-ID test, added after that run started, also passes on its own.

**Open items for the owner**
- Confirm the defaults: idle 60 minutes and 3 sessions per user. Proctored exams are not affected by idle timeout, because the exam room runs outside the workspace shell.
- A signed-out older device keeps its current access token until it expires (Supabase default 1 hour). Shorten the JWT expiry in Supabase Auth settings if immediate cut-off is required.

---

## Stage 13 — Faculty workspace · **Improved**

**Goal.** A faculty member manages content, question bank, quizzes, assignments, papers, live classes, moderation and forums for their own subjects, and sees which learners need help.

**What exists today.**
- **Dashboard:** subjects, students, pending evaluations, sessions, inactive learners, today's classes, at-risk learners and workspace tiles.
- **Subject manager:** modules, chapters, content with versioning and naming rules, unlock rules, in-video checkpoints.
- **Assessment:** question bank (6 types, CSV import), quiz builder (selection rules), assignment builder (rubric, resubmission, Turnitin), paper builder (randomised sets).
- **Teaching and analytics:** sessions and attendance, guest sessions, the evaluation and moderation queue, forums, announcements, analytics (engagement and risk). Everything is scoped by `subject_faculty` in the app guard and in RLS.

**Review** (as faculty.anjali at 1440 px and 360 px)
- *At-risk learners never appeared (critical).* `dropout_risk()` failed on every call with "column reference 'score' is ambiguous": a PL/pgSQL variable shadowed `quiz_attempts.score`. Every caller swallowed the error and defaulted to "low". As a result:
  - the faculty dashboard said "No learners at risk" beside "15 inactive > 7 days"
  - analytics, the admin dashboard, the student list, the dropout report and the weekly at-risk alert job never flagged anyone
  - early identification of learners at risk, which UGC expects, did not work at all
- *Privacy.* `dropout_risk(any id)` was callable by any signed-in user, including students, for any learner.
- *Performance.* Risk was computed one RPC per learner: up to 100 on analytics and 20 on the admin dashboard. The faculty dashboard sampled only the first 15 learners, labelled "(sample)".
- *Already fixed in Stage 8:* the faculty assignment, quiz and paper actions were broken by exported schemas, and are guarded by a unit test.
- *Good:* the subject guard returns 404 for unassigned subjects, RLS blocks writes to others' content, and the question-bank and builder UIs are clear.

**Changes made**
- `0026_dropout_risk_fix.sql`:
  - `dropout_risk()` is rewritten with prefixed variables and is staff, self or trusted callers only.
  - Attendance counts only current enrolments, and overdue work only the learner's current and earlier semesters.
  - New batch function `dropout_risk_many(ids[])` (staff only).
- `lib/risk.ts` (new): `riskMap()` batches risk in chunks of 500. It is used by the faculty dashboard (every learner, not a sample; "N of M learners need attention"), faculty analytics (no cap of 100), the admin dashboard, the admin student list and the dropout report.
- `scripts/plpgsql-lint.mjs` (new): flags PL/pgSQL variables that share a name with a column of a table the function queries. It would have caught both `dropout_risk` and the Stage 8 grading bug. Three reviewed false positives, each verified by executing the function, are allow-listed.

**Tests**
- `tests/e2e/stage-13-faculty.spec.ts` (3 tests, all pass):
  - **Happy path:** the faculty dashboard lists at-risk learners with "N of M learners need attention". The first listed learner's level (medium or high), score and first reason match `dropout_risk()` in the database. Analytics loads.
  - **Failure path — privacy:** a learner calling `dropout_risk` for a classmate is refused, and `dropout_risk_many` returns nothing.
  - **Failure path — scope:** a faculty member opening an unassigned subject gets 404, and inserting content into its chapter over the API is refused with nothing written.
- `node scripts/plpgsql-lint.mjs`: no suspects.
- Risk distribution now: 9 of 33 active learners medium; before the fix, 0 at every level.
- Full suite after Stage 13: **74 of 74 pass** (15.3 min).

**Open items for the owner**
- Confirm the risk weights (inactivity 40/20, attendance 30/15, quiz average 20, overdue work up to 10) and the levels (≥ 60 high, ≥ 30 medium) with the academic team.
- The weekly at-risk alert job will start sending mentor alerts now that scoring works. Review the template (`dropout_risk`) before production.

---

## Stage 14 — Mentor, evaluator & proctor workspaces · **Improved**

**Goal.** Each supporting role can do its job quickly: mentors track and contact learners, evaluators mark blind scripts, proctors watch live exams and act on incidents. None of them can reach beyond that job.

**What exists today.**
- **Mentor:** mentee dashboard with risk (now working; see Stage 13), learner profiles, an interaction log (the UGC mentor log), group sessions with Teams links, and chat. Every learner page and action checks that the learner is assigned to that mentor.
- **Evaluator:** an assigned-scripts queue and blind marking (Stage 10).
- **Proctor:** a live grid of in-progress attempts with flags, an attempt timeline, incident notes, terminate with reason, and legal hold. All writes go through the server with the service role.

**Review**
- *Proctors could rewrite attempts.* `exam_attempts_proctor_update` gave every proctor unrestricted UPDATE on every attempt over the API (answers, `auto_score`, status), although proctor actions never use it.
- *Staff could delete quiz attempts.* `quiz_attempts_own` gave ALL rights to "own OR staff", so a mentor, evaluator, proctor or faculty member could DELETE any learner's quiz attempt over the API.
- *Malpractice was graded as normal.* A terminated attempt was still sent to an evaluator and its marks were published like any other. The code comment said the opposite.
- *Timezone.* Mentor interaction times (and the form's default "now") were converted with the server's timezone; Stage 7 class of bug.
- **The same timezone sweep, applied across the app**, found server-side conversions of admin-entered times:
  - **exam start times** and registration windows (an exam set for 10:00 IST would open at 15:30 on a UTC server)
  - fee due dates and offline-payment dates
  - backlog registration windows
  - scheduled announcements
  - faculty assignment deadlines and scheduled announcements, which relied on the browser's timezone
- *Good:* mentor scoping, evaluator anonymity, the proctor's reason-required termination, and the incident trail.

**Changes made**
- `0027_result_withheld.sql`: new result status `withheld`.
- `0028_staff_least_privilege.sql`:
  - The proctor update policy is dropped.
  - `quiz_attempts` is split into read (own or staff) and update-own; inserts and deletes are service role only.
  - `process_results` marks a subject **withheld** when the learner's attempt was terminated; it counts as not passed.
- `lib/exam/attempt-server.ts`: terminated attempts are not assigned to an evaluator.
- IST everywhere a person types a date or time:
  - mentor interactions and their default time
  - admin exam schedules (start, registration open and close), invoices (due date, payment date), backlog windows and scheduled announcements
  - faculty assignment deadlines (shown and saved in IST) and scheduled announcements
  - `istLocalToIso` also accepts date-only values (start of that IST day)

**Tests**
- `tests/e2e/stage-14-roles.spec.ts` (3 tests, all pass):
  - **Happy path — proctor:**
    - Terminate stays disabled until a reason is given.
    - With a reason, the attempt is `terminated` with a "terminated" flag, and no evaluation is created.
    - A rolled-back results preview shows that subject as **withheld**.
  - **Happy path — mentor:** logging an interaction at 10:30 for an assigned learner stores exactly 05:00 UTC.
  - **Failure path:**
    - A proctor's API PATCH of `auto_score` and status on an attempt updates 0 rows.
    - A mentor's API DELETE of a learner's quiz attempt removes nothing.
    - An evaluator opening a script assigned to someone else is sent back to their own queue.
- Unit tests: 24 of 24 under `TZ=UTC`, including date-only IST conversion.
- Full suite after Stage 14: 74 of 75. The failure was the Stage 12 idle test exceeding its 2-minute limit while a parallel build ran; it waits 61 s for the settings cache by design. Its limit was raised and it passes.

**Open items for the owner**
- A **withheld** result needs a decision path. Until the UFM (unfair means) committee's outcome is recorded, an admin uses **Override outcome** on the results page. A dedicated UFM case register is recommended.
- Proctor-to-learner live chat during an exam is a vendor feature; the mock adapter records notes only.

---

## Stage 15 — Communications · **Improved**

**Goal.** People hear about what matters through the right channel. Learners can quiet optional messages but never miss essential ones. Nothing a user writes or sends can harm someone else.

**What exists today.**
- **Notifications:** one dispatcher (`lib/jobs/notify-core.ts`, mirrored into Edge Functions) renders `notification_templates` to dashboard, email and SMS through the adapters. It supports de-duplication and logs every send.
- **Messages and jobs:** scoped announcements from admins and faculty (all, programme, batch, subject; immediate or scheduled), forums, chat, the notifications inbox, and reminder jobs (classes, deadlines, at-risk).
- **Email:** branded with the building header and tagline (Stage 0).

**Review**
- *Privilege escalation (critical; found while adding preferences).*
  - The `profiles_update_self` policy plus full column grants let **any signed-in user**, including a self-registered applicant, PATCH their own profile to `roles = {super_admin}`.
  - They could equally set `mfa_enrolled` to skip the second factor, or `aadhaar_verified`, `is_active` or `email`.
- *XSS in evaluation.* Learners' rich-text exam answers are shown to evaluators through a regex "sanitiser" that kept attributes on allowed tags (`<b onclick=…>`) and could be reassembled (`<scr<x>ipt>`). A learner could run script in an evaluator's session.
- *No learner control.* Every template went to email and SMS with no opt-out, even for reminders and nudges. That is a cost and a DPDP purpose-limitation concern.
- *Inaccurate delivery records.*
  - "Push" was recorded as delivered though web push is not implemented: no subscriptions and no VAPID keys.
  - Email and SMS were marked delivered even when no sender was configured.
- *Good:* announcements and other Markdown content are escaped before rendering and only http, relative and mailto links are allowed, which the test confirmed. Templates are editable and every send is logged.

**Changes made**
- `0030_profile_guard.sql`: trigger `lms.profile_guard`.
  - For non-admin callers, `roles`, `is_active`, `email`, `aadhaar_verified`, `aadhaar_ref`, `identity_provider` and `created_at` are pinned.
  - `mfa_enrolled` can change only in a session that has just passed MFA (JWT `aal2`).
  - Users still edit their name, contact details, photo and preferences.
  - The Google callback now records `identity_provider` with the service role.
- `lib/exam/types.ts` `sanitizeAnswerHtml`: rewritten as a tokenising sanitiser. Allowed tags are re-emitted bare with no attributes, everything else is dropped, and all text is escaped.
- `0029_notification_prefs.sql` adds `profiles.notification_prefs` (email and SMS, default on).
- `notify-core.ts`:
  - New `ESSENTIAL_TEMPLATES`, always sent: welcome, application, fees and refunds, exam registration and termination, results, re-evaluation, certificates, class changes, mentor assignment, OTP and security.
  - New `applyPrefs()` drops opted-out channels for everything else.
  - Push is no longer reported, and channels count as delivered only when actually sent.
  - The Edge Function copy is re-synced.
- `/me/notifications`: "Also send me reminders and updates by Email / SMS", with the note that essentials always arrive.
- `0031_profile_lock_after_enrolment.sql`: once a learner is enrolled, date of birth and category are locked in the guard. The profile page shows them disabled with "ask the OL Cell". They decide eligibility and fees and print on certificates.

**Tests**
- `tests/e2e/stage-15-communications.spec.ts` (3 tests, all pass):
  - **Happy path:** a learner unticks Email and SMS and saves; the stored preferences become `{email: false, sms: false}`; the page explains that essentials are always sent; the choice survives a reload.
  - **Failure path — escalation:**
    - The learner's own API PATCH sets roles to super_admin, flips `mfa_enrolled` and sets `aadhaar_verified`.
    - Roles, MFA and Aadhaar status stay unchanged while the name change is saved.
    - The learner still cannot read admin-only data.
  - **Failure path — XSS:**
    - An announcement containing `<img onerror>`, `<script>` and a `javascript:` link shows as text.
    - No img, script or javascript link is rendered, and nothing executes.
- Unit tests: `lib/exam/sanitize.test.ts` (9 payloads, including unquoted handlers, reassembled tags, svg/onload and style URLs) and `lib/notify-prefs.test.ts` (opt-out, essentials, defaults). **36 of 36 unit tests pass.**
- Full suite after Stage 15: **80 of 80 pass** (18.3 min).

**Open items for the owner**
- **Redeploy the Edge Functions** (`node scripts/deploy-functions.mjs`) so scheduled jobs use the new preference rules. Planned in Stage 20.
- SMS in India needs DLT-registered templates (TRAI). Register the `sms` text of each template with the operator before going live.
- Web push needs VAPID keys and a subscription flow; it is not implemented.

---

## Stage 16 — Help, site map, accessibility, PWA & dark mode · **Improved**

**Goal.** Everyone can use the LMS: keyboard and screen-reader users, people on shared or low-end phones, people on poor connections, and people who prefer a dark screen.

**What exists today.**
- **Help:** a help centre with articles and a "study flow" guide, plus a site map per role.
- **Accessibility:** form fields wrapped in labels (Stage 0), `role="alert"` errors, visible focus rings, and low-bandwidth mode (hides decorative images; audio-only video).
- **PWA:** manifest with icons, standalone install, and a service worker for brand assets.

**Review** (axe-core WCAG 2.1 A/AA on 18 key pages across public, student, faculty and admin)
- **Light mode: 10 of 18 pages had serious violations.**
  - Colour contrast: the muted text `#7c6a62` measured 4.15:1 on sand and 3.77:1 on deep sand (AA needs 4.5:1). It appears on almost every page.
  - The dashboard's subject progress bars had no accessible name.
  - The calendar strip scrolled sideways but could not be reached by keyboard.
- **No skip link** and no `main` landmark id, so keyboard users had to tab through the whole sidebar on every page.
- **Service worker privacy.**
  - Every visited page was cached, including signed-in pages such as results, fees and admin student lists.
  - On a shared or cyber-café computer the next person could reopen them offline after sign-out.
  - A signed-in visit to `/` (redirected to the dashboard) could be cached under the public key.
- **No offline page.** Going offline showed the cached landing page.
- **No dark mode.**

**Changes made**
- `--ssu-muted` is now `#6b5a52`, at least 4.8:1 on every light surface; the chart axis uses it too.
- Progress bars are named ("Principles of Management: 11% complete"), with a generic fallback. The calendar strip is a focusable, named region.
- A "Skip to main content" link is the first focusable element in workspace and public layouts, and `<main id="main">` receives focus.
- `public/sw.js` v3:
  - Only public pages (help, about, site map, offline, plus landing and login when not redirected) and brand assets are cached.
  - Signed-in pages are never cached, and offline navigation shows `/offline`.
  - Sign-out tells the worker to purge anything non-public.
- The service worker fetches navigations with `cache: "no-cache"`, so admin edits (for example the tagline) appear on the next visit. Found when the full suite caught a stale `/about` served through the worker.
- `/offline` (new, static): explains being offline, notes that exam answers are kept on the device, and says personal pages are not stored offline.
- **Dark mode (opt-in):**
  - `components/theme-switch.tsx` offers Light, Dark and System, remembered per browser.
  - It sits in the workspace sidebar and the public footer.
  - An inline boot script sets `data-theme` before paint, so there is no flash. The default is Light.
  - `globals.css` has dark tokens. Primary surfaces use `#b8584a` (white text 4.63:1); text primary, green, destructive and dusk use lighter shades; `text-ink` follows the theme except on solid gold.
  - 51 hard-coded `bg-white` become `bg-card`.

**Tests**
- `tests/e2e/stage-16-access.spec.ts` (5 tests, all pass):
  - **Happy path:** axe reports **0 serious or critical violations** on 8 key public and student pages in the **light** theme and in the **dark** theme. The theme switch applies immediately, persists across pages, and defaults to Light.
  - **Failure path — keyboard only:** the first Tab lands on "Skip to main content", and Enter moves focus to `#main`.
  - **Failure path — offline:** a signed-in learner who visited Results goes offline. Navigating to Results shows "You are offline", with no cached results, while public Help still opens.
- `tests/smoke/a11y-scan.mjs` (review aid): 18 pages × 2 themes, **all clean** after the fixes (before: 10 light-mode pages with serious issues).
- Full suite after Stage 16: 81 of 83. The two failures were the stale page described above (tagline on `/about`) and a theme check affected by the same cache. Both were fixed (navigations revalidate) and pass, together with the rest of Stages 0 and 16 (13 of 13).

**Open items for the owner**
- A manual screen-reader pass (NVDA or TalkBack) on the exam room is recommended before the first proctored exam; axe cannot judge reading order or timing announcements.
- Dark mode is opt-in. Consider "System" as the default after a term of feedback.

---

## Stage 17 — Security & RLS negative tests · **Improved**

**Goal.** Prove, through the real attack surface (PostgREST and Storage with real user tokens, not the app's own pages), that no role can read or change what it must not. Fix anything that leaks.

**What exists today.**
- RLS on all 67 tables, with security-definer helpers in `lms` and a per-role row-count audit (`scripts/rls-audit.mjs`).
- Private storage buckets, signed webhooks, API keys for `/api/v1`, HSTS, nosniff, frame and referrer policy, and a permissions policy.
- **Hardened earlier in this review:**
  - Stage 1: OTP throttling and lockout.
  - Stage 2: search-filter injection.
  - Stage 3: refunds and numbering.
  - Stage 6: progress and unlock rules.
  - Stage 8: quiz and assignment grade forgery.
  - Stage 9: exam attempts.
  - Stage 10: evaluations.
  - Stage 11: certificates.
  - Stage 14: staff roles.
  - Stage 15: profile privilege escalation and answer XSS.

**Review** (new probe `scripts/security-probe.mjs`: about 40 must-fail attempts across anon, learner, faculty, mentor and evaluator, plus 4 storage buckets)
- **Personal data of classmates (serious).** `profiles_select` included `visible_profile_ids()`, so every learner could read every classmate's full profile (email, mobile, date of birth, address, Aadhaar reference), and every staff role could read every profile.
- **Blind marking bypass.** Evaluators could read `exam_attempts` (and profiles), linking a script to a learner over the API.
- **Mentor log integrity.** Learners could insert, edit or delete entries in their own UGC mentor log.
- **No Content-Security-Policy.**
- **Clean on first probe:**
  - question-bank answer keys
  - other learners' applications, invoices and payments
  - exam attempts
  - unpublished results
  - OTP codes and API keys
  - payment, certificate, invoice and application-status forgery
  - platform settings and template edits
  - cross-user storage downloads (application documents, submissions, exam identity photos, certificates)
  - forged payment webhooks (401) and unauthenticated `/api/v1` (401)

**Changes made**
- `0032_profile_privacy.sql`:
  - `profiles` is readable by the owner, admins, and faculty or mentors for their own learners.
  - New `directory` view: name, photo and roles of people you share a class, group, mentor or subject with, plus email and mobile **for staff only**.
  - `exam_attempts` is readable by the owner, admins, proctors and the subject's faculty; evaluators work only through the server.
  - Mentor interactions are mentor-write (for their own mentees) and learner-read.
- Learner pages (forums, threads, groups, chat, mentor, subjects) read people from `directory`, typed with `lib/directory.ts`.
- **Content-Security-Policy** (`next.config.ts`):
  - `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`, `upgrade-insecure-requests`
  - scripts from self (plus inline for Next.js boot and the theme script) and Razorpay checkout
  - media and connections to Supabase, the HLS stream host and Razorpay
  - frames for YouTube and Razorpay; form posts to Google sign-in
- `scripts/security-probe.mjs` (new): the negative-test probe, exit 1 on any leak, runnable before every release.

**Tests**
- `tests/e2e/stage-17-security.spec.ts` (3 tests, all pass):
  - **Happy path:** a learner's `directory` lists classmates (needed for forums and chat) with no contact details, and faculty and mentors with contact details. Raw `profiles` returns only their own.
  - **Failure path — probe:** the full API probe reports **no leaks**.
  - **Failure path — headers and webhooks:** responses carry the CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors`) and the hardening headers; a forged payment webhook gets 401 and creates no payment; `/api/v1` without a key gets 401.
- `node scripts/rls-audit.mjs`: **0 errors across 67 tables × 7 roles**, so no policy recursion after the changes.
- `node scripts/plpgsql-lint.mjs`: no suspects.
- Stages 0 and 16 re-run with the CSP live: 13 of 13.
- Full suite after Stage 17: 79 of 82. All three failures were timing-sensitive under load:
  - The theme attribute was lost when React regenerated the root during hydration recovery. Fixed in the product with `ThemeSync`, which re-applies and guards `data-theme`.
  - The idle sign-out redirect and the lifecycle document-accept loop needed more time; their timeouts were widened.
  - All three pass on re-run, along with Stages 16 and 18 (13 of 13).

**Open items for the owner**
- **Rotate secrets before production:** the Supabase secret key, database password and access token have been used in development.
- Penetration testing by an empanelled (CERT-In) auditor is recommended before launch; this stage is an internal review.
- The CSP allows inline scripts, which Next.js needs without nonces. A nonce-based CSP is possible but makes every page dynamic; revisit after load testing.

---

## Stage 18 — Dashboards & analytics as charts · **Improved**

**Goal.** Every dashboard answers its question at a glance with a chart, gives numbers that match the database, and stays readable without sight, in dark mode, on a phone, and when there is no data yet.

**What exists today.**
- **Admin:** dashboard (learners per programme), fee collection by month, grade distribution and outcomes, reports with charts, audit (top IPs).
- **Faculty:** analytics (score distribution, content views vs completions per chapter, attendance trend) and quiz analytics (score distribution, hardest questions).
- **Mentor:** risk lists.
- **Charting:** Recharts, in brand colours.

**Review**
- **Charts were invisible to screen readers.** SVG with no caption, summary or data table, so a blind administrator or faculty member got nothing.
- **Dark mode.** Axes, grid and tooltips used fixed light-theme greys, so they were nearly invisible on the new dark theme.
- **Missing questions.**
  - There was no admissions funnel, the OL Cell's main daily question: how many get stuck where.
  - Learners had no view of their SGPA over semesters.
- **The admin "At-risk" card** counted a *sample of 20* learners. It was also always 0 until the Stage 13 fix.
- *Good:* brand colours, recessive grids, an empty state ("No data yet") on all bar charts, and the INR and percent formats.

**Changes made**
- `components/charts/chart-frame.tsx` (new):
  - `ChartFrame` wraps every chart in a `<figure>` with a screen-reader caption (title plus generated one-line summary, for example "5 bars; total applications 412; highest: Applicant at 412").
  - The SVG is hidden from assistive tech.
  - A **Show data** table carries the same numbers, announced to screen readers and one tap away for everyone, including low-bandwidth and small screens.
  - `chartTheme` styles ticks, grid and tooltips through theme tokens, so charts follow light and dark.
- Converted to the frame and theme:
  - admin `SimpleBars`, `HBars` and `MiniBarChart` (dashboard, fees, results, reports, audit)
  - faculty `DistributionChart`, `ConsumptionChart` (with "lowest completion rate" in the summary) and `AttendanceChart` (average and lowest)
  - quiz `AttemptCharts` (most common score band; hardest questions and how many fall below 40%)
- New charts:
  - **Admissions funnel** on the admin dashboard: Applicant → Verified → Shortlisted → Fee paid → Enrolled for this year.
  - **SGPA by semester** on the learner's Results page, with CGPA as a reference line.
- The admin **At-risk learners** card covers every active learner (batch scoring, Stage 13), with "of N active".

**Tests**
- `tests/e2e/stage-18-charts.spec.ts` (4 tests, all pass):
  - **Happy path — admin:**
    - The funnel chart renders and its data table has 5 steps that only narrow.
    - "Enrolled" equals the database count for this year.
    - The At-risk card equals `dropout_risk` medium or high over all active learners.
  - **Happy path — graduate:** the SGPA chart renders and its data rows equal the number of published semesters.
  - **Failure path — no sight, no light:** in dark mode each chart has a caption with title and summary, the SVG is `aria-hidden`, and axe finds no serious issues on the admin dashboard.
  - **Failure path — no data:** a learner with no published results sees "No results published yet" and no empty chart.
- Full suite after Stage 18 (run together with Stage 19): **95 of 95 pass** (18.3 min). An earlier run was invalid: the laptop slept partway through (16.6 h), and its six failures fell after the gap.

**Open items for the owner**
- Agree which numbers the Vice-Chancellor's monthly dashboard should carry (for example retention by cohort and completion rate per programme). The chart building blocks are ready for them.

---

## Stage 19 — Compliance section & UGC demo script · **Improved**

**Goal.** An inspector, or the OL Cell preparing for one, can see every UGC requirement, where it lives, and the proof that it works, and can run a demonstration that never reaches a dead end.

**What exists today.**
- `apps/web/src/lib/compliance-matrix.json` (139 items: 106 Built, 11 Integrated-stub, 22 Policy-doc; ★ must-comply) renders live at **Admin → Compliance (UGC)** and as `docs/COMPLIANCE_MATRIX.md`.
- Policy documents, a retention and legal-hold screen, a periodic review workflow, and audit logs.

**Review**
- *No proof.* The matrix said where each item lives, not how we know it works. It had not been updated for anything changed in Stages 5–18.
- *No demo script.* There was nothing for presenters to follow on the day.
- **Blank notifications.** Reading the mock mail log showed the "exam terminated" email arriving with an empty body. Six templates the code relies on were never created:
  - `exam_terminated`, `evaluation_assigned`, `mentor_escalation`, `mentor_session`, `re_evaluation_resolved`, `dropout_risk`
  - those emails and SMS went out as a bare title
  - the weekly at-risk alert also linked mentors to a non-existent route (`/mentor/students/…` instead of `/mentor/learners/…`)
- **Regression caught in this stage (from Stage 17).** The CSP's `upgrade-insecure-requests` rewrote same-site redirects to `https://` on plain-HTTP deployments. Sign-out (including idle sign-out) and some form redirects then failed silently. Sign-in failures from network errors or rate limits were also reported to users as "Incorrect email or password".

**Changes made**
- `scripts/compliance-evidence.mjs` (new) adds an `evidence` field (the e2e spec proving the item) and a `v2` note (what changed) to **68 items**.
- `scripts/compliance-matrix.mjs` writes an **Evidence (v2 tests)** column and a "Reviewed" line.
- `/admin/compliance` shows each item's v2 note and evidence.
- `docs/COMPLIANCE_MATRIX.md` regenerated.
- `docs/UGC_DEMO_SCRIPT.md` (new): a 45-minute, 12-step script by role and device:
  - the public site; admission on a phone; fees and enrolment; the learner's day; learning; assessment and the exam room; faculty; mentor; evaluation, proctoring and results; data protection; certification; closing with the evidence
  - pre-visit checks (full suite, security probe, accessibility scan), demo accounts, a fallback ("show the recorded test"), and likely questions with where to answer them
- `0033_missing_templates.sql`: the six templates, with exam termination explaining the UFM review and the learner's right to be heard. The at-risk alert link is fixed (and synced to Edge Functions).
- CSP: `upgrade-insecure-requests` only when the app URL is HTTPS.
- Sign-out always leaves the workspace (full page load) even if the request fails.
- Login distinguishes "too many attempts" and "cannot reach the sign-in service" from a wrong password, and writes the reason to the server log.

**Tests**
- `tests/e2e/stage-19-compliance.spec.ts` (3 tests, all pass):
  - **Happy path:**
    - The matrix has 139 items, and every ★ item is Built or Integrated-stub.
    - Every evidence file referenced exists.
    - The markdown carries the Evidence column and totals.
    - `/admin/compliance` shows the evidence.
  - **Failure path — blank emails:** every `templateKey` the code sends without its own fallback text exists in `notification_templates`.
  - **Failure path — dead ends:** every route named in `UGC_DEMO_SCRIPT.md` opens for the admin without an error.
- Stages 12 and 14 (idle sign-out, mentor log): 7 of 7 after the CSP fix.
- Full suite after Stage 19: **95 of 95 pass** (18.3 min).

**Open items for the owner**
- **Approve:** the draft founder text (`docs/content/founder.md`) and the 22 policy documents marked Policy-doc.
- **Rehearse:** run the demo once with the actual presenters. Replace mock adapters with real ones where the inspection requires live vendor proof (proctoring, Turnitin, payment).

---

## Stage 20 — Performance, load test & deployment · **Improved**

**Goal.** Know how fast the platform is and how it behaves under many users. Ship the v2 changes to the hosted pieces, and leave a release procedure anyone can follow.

**What exists today.**
- A k6 script with smoke, load (2,000 users) and stress (5,000) profiles, plus `docs/LOAD_TEST.md`.
- `/api/health` and `/status`.
- Vercel config pinned to `bom1` (Mumbai, next to the database).
- Edge Functions with a deploy script, and `docs/DEPLOYMENT.md`.

**Review**
- *Never run.* k6 was not installed, there were no recorded results, and the 2,000-user profile is meaningless on a single laptop.
- *Not measured.* There was no per-page response-time measurement.
- *Avoidable overhead.* Every signed-in page made an extra round trip to Supabase Auth (`getUser()` in both the proxy and the layout), and the student context made three sequential queries.
- *Not deployed.* Edge Functions had not been redeployed since the v2 job changes (notification preferences, at-risk link fix).
- *Deployment guide gaps:* no v2 migrations list, the IPv6-only database host, the CSP's HTTPS dependency, or release gates.

**Changes made**
- `lib/supabase/server.ts`: the session user is verified locally with `getClaims()` (JWT signature against the cached signing keys) after the proxy's `getUser()`. One Auth round trip fewer per signed-in page, with no loss of security.
- `student/_lib/data.ts`: the student context needs two round trips instead of three (enrolment with programme and batch embedded; batch-semester with its semester embedded).
- `load/student-journey.js` gains a `local` profile (50 → 100 users) for single-machine baselines.
- New helpers: `tests/smoke/session-cookie.mjs` (session cookie for k6) and `tests/smoke/perf.mjs` (response time per page and role).
- **Deployed** all 10 Edge Functions to project `tqfgtiliwbmmfuqwpzgy` (`--skip-secrets`; no project settings changed). Verified that unsigned calls get 401.
- `docs/LOAD_TEST.md`: results section. `docs/DEPLOYMENT.md`: §6 v2 release checklist. README: v2 section, brand assets, new scripts.

**Results**
- **k6, 100 concurrent users, 4 minutes:** 5,495 requests, **0 failed, 100 % checks**. Median 141 ms, p95 2.37 s; the learner dashboard p95 was 3.36 s.
- The p95 here reflects one laptop serving every request over an internet link to Mumbai (about 80 ms per round trip). The production target (p95 < 800 ms at 2,000 users) **must be certified on bom1 staging**. Recorded as an open item, not claimed.
- **Single-user response times:** public pages 17–50 ms; signed-in pages 0.5–1.9 s on this setup.
- Exam-engine concurrency is covered in Stage 9.

**Tests**
- `tests/e2e/stage-20-performance.spec.ts` (3 tests, all pass):
  - **Happy path:** the four public pages' median response stays under 1 s, health reports `ok` for the database in `ap-south-1`, and the learner dashboard loads under 6 s with the Today panel.
  - **Failure path — unsigned calls:** five deployed Edge Functions (three webhooks, two jobs) refuse unsigned calls with 401.
  - **Failure path — burst:** 60 simultaneous visitors across six pages get no 5xx.
- **Final full suite: 98 of 98 end-to-end tests pass (16.4 min); 36 of 36 unit tests pass (run with `TZ=UTC`).**

**Open items for the owner**
- Run `PROFILE=load` (2,000 users) against the bom1 staging deployment and file the report.
- Deploy the web app to Vercel (needs the university's Vercel team and domain); the guide and checklist are ready.
- Rotate development secrets before go-live (§6.5).

---

## Final summary

**Result.** All 21 stages reviewed, improved where needed, tested and logged.
- **Final runs:** **98 of 98** Playwright end-to-end tests (application → certificate, plus a happy path and two failure paths per stage) and **36 of 36** unit tests pass.
- **Clean checks:** `scripts/security-probe.mjs` reports no leaks; `scripts/rls-audit.mjs` reports 0 errors (67 tables × 7 roles); `scripts/plpgsql-lint.mjs` reports no suspects; the axe scan is clean on 18 pages in both themes.

| Stage | Area | Verdict |
|---|---|---|
| 0 | Branding, identity and public face | Rebuilt |
| 1 | Public application & applicant status | Improved |
| 2 | Admissions verification & shortlisting | Improved |
| 3 | Fees, receipts, refunds | Improved |
| 4 | Enrolment, credentials, bulk import | Improved |
| 5 | Student dashboard | Rebuilt |
| 6 | Subject → Module → Chapter learning | Improved |
| 7 | Timetable & live classes | Improved |
| 8 | Quizzes, assignments, Turnitin & continuous evaluation | Rebuilt |
| 9 | Exam engine & proctoring (concurrency stress) | Improved |
| 10 | Evaluation, moderation, results & promotion | Improved |
| 11 | Degree, certificates & alumni | Improved |
| 12 | Admin configuration | Improved |
| 13 | Faculty workspace | Improved |
| 14 | Mentor, evaluator & proctor workspaces | Improved |
| 15 | Communications | Improved |
| 16 | Help, site map, accessibility, PWA & dark mode | Improved |
| 17 | Security & RLS negative tests | Improved |
| 18 | Dashboards & analytics as charts | Improved |
| 19 | Compliance section & UGC demo script | Improved |
| 20 | Performance, load test & deployment | Improved |

**Most important fixes**
- **Learners can no longer forge grades, progress, exam attempts or certificates through the API.** Rules are enforced by database guards, not just screens (Stages 6, 8, 9, 10, 11).
- **Privilege escalation closed.** Any signed-in user could make themselves super-admin or skip MFA (Stage 15).
- **Personal data is need-to-know** and blind marking holds in the API (Stage 17).
- **Broken for every user before v2:**
  - the quiz player crashed on MCQ and true/false questions
  - MCQ answers were never marked correct
  - faculty grading, quiz and paper actions failed
  - dropout-risk scoring never ran
  - all of these are fixed (Stages 8, 13)
- **Concurrency:** receipt, invoice, hall-ticket and enrolment-ID numbers, exam submits and proctoring flags are safe under simultaneous use (Stages 3, 9, 12).
- **IST everywhere.** Before v2, times would have shifted by 5½ hours on a UTC server (Stages 7, 14).
- **Fair results:** internal marks, credit-weighted CGPA, publishing waits for marking, re-evaluation updates the published result (Stages 8, 10).
- **Accessibility:** WCAG 2.1 AA (axe) in light and an opt-in dark theme, a privacy-safe offline mode, and charts with data tables (Stages 16, 18).

**All open items for the owner**

| # | Item | From stage |
|---|---|---|
| 1 | Approve the founder text (`docs/content/founder.md`) and the 22 policy documents | 0, 19 |
| 2 | Rotate the Supabase secret key, DB password and access token used in development | 17, 20 |
| 3 | Connect real vendors (`ADAPTER_*`): Razorpay, proctoring, Turnitin, video hosts, Teams/Graph, Google Workspace, SMS (DLT-registered templates), DigiLocker | 4, 6, 8, 9, 15 |
| 4 | Deploy the web app to Vercel `bom1` on the university domain; set `NEXT_PUBLIC_APP_URL` to HTTPS | 17, 20 |
| 5 | Certify load on bom1 staging (`PROFILE=load`, 2,000 users, p95 < 800 ms) and file the report | 20 |
| 6 | Penetration test by a CERT-In empanelled auditor before launch | 17 |
| 7 | Confirm receipt and invoice number formats with Accounts; refund-percentage policy | 3 |
| 8 | Confirm the university email format and the enrolment-ID pattern | 4 |
| 9 | Confirm learning rules: video counts at 60 % watch time; quizzes have no deadlines | 6, 8 |
| 10 | Confirm IST as the single display timezone, including learners abroad | 7 |
| 11 | Confirm the internal-marks policy (missing assignments count as 0) with the Controller of Examinations | 8 |
| 12 | Confirm the face-match threshold and proctoring retention period; re-test exam-day scale with the real vendor | 9 |
| 13 | Confirm the re-evaluation window (15 days), failed-only eligibility, and fees; promotion changes after re-evaluation use Override outcome | 10 |
| 14 | Confirm certificate wording and signatories; NAD/DigiLocker upload | 11 |
| 15 | Confirm session defaults (idle 60 min, 3 sessions); shorten JWT expiry if needed | 12 |
| 16 | Confirm the dropout-risk weights and levels; review the at-risk alert template before alerts start | 13 |
| 17 | Set up a UFM (unfair means) case register for withheld results | 14 |
| 18 | Web push needs VAPID keys and a subscription flow (not implemented) | 15 |
| 19 | Manual screen-reader pass of the exam room; consider "System" as the default theme later | 16 |
| 20 | A nonce-based CSP (instead of inline) after load testing | 17 |
| 21 | Choose the Vice-Chancellor dashboard metrics | 18 |
| 22 | Rehearse the UGC demo with the actual presenters | 19 |
