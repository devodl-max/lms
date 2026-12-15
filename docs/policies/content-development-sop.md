# Content Development Standard Operating Procedure

| Field | Value |
|---|---|
| Document | Content Development SOP (UGC checklist sections U and G — content production workflow) |
| Version | 1.0 |
| Effective date | 1 October 2026 |
| Approved by | Director, CDOE, Sri Sri University |
| Owner | Instructional Design Lead, OL Cell |
| Applies to | Faculty, instructional designers, media production staff, course coordinators |

## 1. Purpose

To ensure every subject on the Platform is produced to a consistent structure, named consistently, reviewed before publication, versioned, and backed up on a second host, so that learners experience the same quality across programs and content is never lost or served from a single point of failure.

## 2. Structure: program → subject → module → chapter → content item

| Level | Rule |
|---|---|
| Subject | 4 to 6 modules; one faculty owner per batch (`subject_faculty`) |
| Module | 3 to 6 chapters; a short description stating the learning outcomes |
| Chapter | 1 to 3 hours of learner effort (`estimated_hours`); one primary video of at most 20 minutes (split longer topics into sequenced videos); reading material; a self-assessment quiz; a discussion prompt |
| Content item | One file or link of a single type: video, pdf, doc, ppt, audio, scorm, link, reading |

### 2.1 Four-quadrant requirement

Every chapter must populate all four quadrants, and the subject page displays them as four labelled sections:

1. **Video lectures** — the primary video (Bunny Stream) with backup URL (YouTube unlisted), captions, and at least one embedded quiz checkpoint.
2. **Reading material** — lecture notes (PDF), slides and curated references; downloadable only when `is_downloadable` is set.
3. **Self-assessment** — end-of-chapter quiz (minimum 10 questions, default 3 attempts, 40 percent pass) and practice questions.
4. **Discussion** — forum prompt posted by faculty, reflective journal task, or group wiki activity.

A chapter cannot be published until all four quadrants contain at least one item; the publish button is disabled otherwise.

## 3. Naming convention: `Unit-Topic-Sequence`

Every content item title must follow `U<unit>-<Topic>-<two-digit sequence>`, validated by `validContentName()` (regex `^U\d{1,2}-[^-]{2,80}-\d{2}$`):

```
U1-Introduction to Demand Forecasting-01
U1-Moving Average Methods-02
U3-Practice Set Working Capital-04
```

- `U<n>` is the unit (module) number; the middle part is the topic in plain words (2–80 characters, no hyphens); the final two digits give the order of the item within the chapter.
- Files uploaded are renamed automatically to `<SUBJECTCODE>_U1-<Topic>-01_v<version>.<ext>` in storage.
- Video indexes: each video's description lists timestamps for sub-topics (for example `02:15 Assumptions`, `07:40 Worked example`) so that the "meaningful video index" appears in the player.

## 4. Production workflow

| Step | Who | Output | Checkpoint |
|---|---|---|---|
| 1. Curriculum mapping | Faculty + Course Coordinator | Module and chapter list with outcomes in `/faculty/subjects` | Coordinator approves structure |
| 2. Storyboard | Faculty with Instructional Designer | Storyboard template per chapter: script outline, visuals, quiz items, reading list | ID sign-off |
| 3. Recording | Faculty with Media Production | 720p MP4, 16:9, clear audio (−16 LUFS), slide text ≥ 24 pt, University title card | Media QC checklist |
| 4. Post-production | Media Production | Captions (auto-generated then corrected), chapter markers, thumbnail | Caption accuracy ≥ 95 percent |
| 5. Upload | Faculty | Video adapter pushes to Bunny Stream (primary) and YouTube unlisted (backup); both URLs stored | Player test on mobile and desktop |
| 6. Reading and assessment | Faculty | PDF notes, question bank entries tagged by chapter and difficulty, quiz with pass percent | Minimum counts met |
| 7. Peer review | Another faculty member of the same discipline | Review form: accuracy, alignment to outcomes, language, accessibility | Reviewer approves or returns |
| 8. Publish | Faculty | `published_at` set; chapter unlock rule confirmed | Coordinator spot-check within 7 days |

Target: all chapters of a semester published **two weeks before the semester start date** (`batch_semesters.start_date`).

## 5. Version control

- Every upload creates a row in `content_versions` with the version number, file reference, author and a mandatory change note.
- Faculty can view history and roll back to any earlier version from the content manager; rollback creates a new version rather than deleting history.
- Published versions are immutable; corrections create version n+1. Students see a "Updated on" marker when the version changes after they first viewed it.
- Superseded video files are retained on Bunny for 90 days and then removed; the YouTube backup of each version is kept unlisted for the life of the course.
- Question-bank items are versioned in the same way; an item used in a locked paper cannot be edited, only cloned.

## 6. Backup host rule

No video may be published with only one URL. The upload flow blocks publishing until `backup_url` is populated. If faculty paste URLs manually, both fields are mandatory. The player tries the primary URL first and switches automatically to the backup on error; the switch is logged (`content.fallback_played`) so that the Platform Administrator can see primary-host failures.

## 7. Accessibility and low-bandwidth standards

Captions on every video; alt text on every image in PDFs where possible; colour contrast at WCAG AA; an audio-only rendition is generated for low-bandwidth mode; PDFs compressed to under 5 MB; no content item requires a plugin.

## 8. Third-party material and copyright

Use only University-created material, openly licensed resources (CC BY, CC BY-SA, NPTEL under its licence) or material with written permission. The source and licence are recorded in the content item description. Faculty confirm the copyright declaration at upload.

## 9. Records

Storyboards, QC checklists and peer-review forms are stored with the subject in Storage (`content/<subject>/qa/`) and summarised in the *Periodic Review Mechanism* reports.

## 10. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 1 Oct 2026 | Initial SOP |
