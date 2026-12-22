# Course content import

These scripts build a programme's courses in the LMS from SSU's own sources:

- **ELM folder:** the self-learning material (SLM), one PDF per subject.
- **QB folder:** the question bank, one workbook per subject, with these sheets: MCQ, Descriptive, Glossary and Syllabus.
- **"OL Content" shared drive:** the recorded lectures, one folder per subject.

They were first used for BBA (BBC101–BBC306) on 22 Dec 2026.

## Steps

1. **Collect the files into one working folder.** Name them `<CODE>.pdf` and `<CODE>.xlsx`/`.xls`, and add `videos.json` (`{code: [{id, title, size}]}`), built from the Drive folder listing. Keep this folder outside the repo: the files are large and belong to SSU.
2. **Find the units in each PDF:**
   - `python slm_body.py <work>` writes `structure.json`. It detects where each unit starts from the "UNIT n" heading followed by "n.1 Objectives".
   - `python slm_units.py <work>` writes `units.json`. It adds unit titles and blocks from the contents page, fixes title typos, and cuts off a book that appears twice in one PDF.
3. **Prepare the bundle:** `python prepare.py <work> bba.config.json`
   - writes one PDF per unit to `<work>/out/<CODE>/unit-NN.pdf`
   - writes `<work>/out/bundle.json`, which holds the subjects, blocks, units, key terms, MCQs, descriptive questions, glossary, and the videos mapped to blocks by their file names
   - the config lists the subject names and semesters, plus mapping rules for videos named by topic, and unit titles for a subject whose PDF is missing
4. **Import:** run this from the repo root:

   ```
   node scripts/content-import/import.mjs <work>/out [--dry] [--no-upload] [--remove-others]
   ```

   - It uploads the unit PDFs to the private `content` bucket, then rebuilds the programme in one transaction. `--dry` rolls the transaction back.
   - Re-running it replaces the programme's subjects.
   - Only with `--remove-others` does it also **remove every other programme**, after moving their enrolments, applications, mentor assignments and groups to this programme. The BBA import used it to replace the demo programmes; never use it once a second real programme exists.
   - Use `--dry` first, and take a backup.

## What each subject gets

| Level | Content |
|---|---|
| Block (module) | A "Video lectures" chapter with the Drive lectures in order, revision lectures last. Each lecture has a checkpoint at 3:00 with 2 MCQs from the block. Plus a block assignment (descriptive questions from the bank, or an applied note) and a pinned discussion thread. |
| Unit (chapter) | The unit's SLM pages as a protected PDF, a "Key terms" reading (glossary terms found in the unit), and an end-of-unit quiz: 10 random MCQs from the unit, or from the block if the unit has fewer than 5. Pass mark 40%, 3 attempts, 15 minutes. |
| Subject | The full glossary (in the first unit), a practice test (25 MCQs, 5 attempts) and an internal assessment (40 MCQs, 1 attempt). |
| Question bank | MCQs are used by the quizzes. Descriptive questions are marked `exam_only`, for question papers. Each question is tagged with its subject code, `unit-n`, Bloom level and CO where the workbook gives them. |

## Notes

- **Videos are linked, not copied.** They play through `/api/content/media/<id>` only once the server has `GOOGLE_SERVICE_ACCOUNT_JSON`, a service account with read access to the shared drive.
- **The demo seeds now stop when imported content is present** (see `seed/lib/guard.mjs`). Pass `--force-demo` only on a throwaway database.
