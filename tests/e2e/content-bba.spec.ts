import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// The BBA course imported from the SSU study material (scripts/content-import): structure, unit PDF, key terms, unit quiz.
test.describe("BBA course content", () => {
  test("learner opens a BBA subject, a unit chapter with its study material, and starts the unit quiz", async ({ page }) => {
    const row = await withDb(async (q) => (await q(`
      select s.id as subject_id, c.id as chapter_id, c.title, ci.id as pdf_id
      from subjects s join modules m on m.subject_id = s.id join chapters c on c.module_id = m.id
      join content_items ci on ci.chapter_id = c.id and ci.type = 'pdf'
      where s.code = 'BBC102' and m.order = 1 and c.title like 'Unit 1:%' limit 1`))[0]);
    expect(row, "BBC102 unit 1 was imported").toBeTruthy();

    await login(page, USERS.student);
    await page.goto(`/student/subjects/${row.subject_id}`);
    await expectNoServerError(page);
    await expect(page.getByText("Block 1: Framework of Management").first()).toBeVisible();
    await expect(page.getByText(/Video lectures · Block 1/).first()).toBeVisible();

    await page.goto(`/student/subjects/${row.subject_id}/chapters/${row.chapter_id}`);
    await expectNoServerError(page);
    await expect(page.getByRole("heading", { name: row.title })).toBeVisible();
    await expect(page.getByText("Unit 1 study material").first()).toBeVisible();
    await expect(page.getByText("Key terms in this unit").first()).toBeVisible();

    // the unit PDF streams through the protected media route
    const pdf = await page.request.get(`/api/content/media/${row.pdf_id}`);
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

    await expect(page.getByText("Unit 1 quiz").first()).toBeVisible();

    // the unit quiz draws 10 real questions from the imported bank (the attempt is removed afterwards)
    const quizId = await withDb(async (q) => (await q(`select id from quizzes where chapter_id = $1 and quiz_type = 'chapter_end'`, [row.chapter_id]))[0].id as string);
    await page.goto(`/student/quizzes/${quizId}`);
    await page.getByRole("button", { name: /start (quiz|new attempt)/i }).click();
    await page.waitForURL(/\/attempt/);
    await expectNoServerError(page);
    const attempt = await withDb(async (q) => (await q(`select a.id, a.question_ids from quiz_attempts a join profiles p on p.id = a.student_id where a.quiz_id = $1 and p.email = $2 order by a.started_at desc limit 1`, [quizId, USERS.student]))[0]);
    try {
      expect(attempt.question_ids.length).toBe(10);
      const first = await withDb(async (q) => (await q(`select body->>'text' as text from question_bank where id = $1`, [attempt.question_ids[0]]))[0].text as string);
      await expect(page.getByText(first.slice(0, 30), { exact: false }).first()).toBeVisible();
    } finally {
      await withDb((q) => q(`delete from quiz_attempts where id = $1`, [attempt.id]));
    }

    // a video-lecture chapter renders its lecture list (playback needs the Drive service account)
    const vc = await withDb(async (q) => (await q(`select c.id from chapters c join modules m on m.id = c.module_id where m.subject_id = $1 and c.title like 'Video lectures%' order by m.order limit 1`, [row.subject_id]))[0].id as string);
    await page.goto(`/student/subjects/${row.subject_id}/chapters/${vc}`);
    await expectNoServerError(page);
    await expect(page.getByText(/Lecture 1 ·/).first()).toBeVisible();
  });

  test("admin sees the BBA programme and its content coverage", async ({ page }) => {
    const bba = await withDb(async (q) => (await q(`select id from programs where code = 'BBA'`))[0].id as string);
    await login(page, USERS.superadmin);
    await page.goto(`/admin/programs/${bba}`);
    await expectNoServerError(page);
    await page.getByRole("tab", { name: "Semesters" }).or(page.getByRole("link", { name: "Semesters" })).or(page.getByRole("button", { name: "Semesters" })).first().click();
    await expect(page.getByText(/6 subject\(s\)/)).toHaveCount(3);
    await page.goto("/admin/coverage");
    await expectNoServerError(page);
    await expect(page.getByText(/BBC1\d\d/).first()).toBeVisible();
  });
});
