import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// The MCA course imported from the SSU study material (scripts/content-import): structure, lab module, unit PDF, quizzes.
test.describe("MCA course content", () => {
  test("admin sees the MCA programme, a subject with its blocks, lab work and quizzes", async ({ page }) => {
    const row = await withDb(async (q) => (await q(`
      select p.id as program_id, s.id as subject_id,
        (select ci.id from content_items ci join chapters c on c.id = ci.chapter_id join modules m on m.id = c.module_id
          where m.subject_id = s.id and ci.type = 'pdf' and c.title like 'Unit 1:%' limit 1) as unit_pdf,
        (select ci.id from content_items ci join chapters c on c.id = ci.chapter_id join modules m on m.id = c.module_id
          where m.subject_id = s.id and ci.type = 'pdf' and m.title = 'Lab work' limit 1) as lab_pdf,
        (select count(*)::int from modules m where m.subject_id = s.id) as modules
      from programs p join subjects s on s.program_id = p.id where p.code = 'MCA' and s.code = 'MCA101'`))[0]);
    expect(row, "MCA101 was imported").toBeTruthy();
    expect(row.modules).toBe(5); // 4 blocks + lab work
    expect(row.unit_pdf).toBeTruthy();
    expect(row.lab_pdf).toBeTruthy();

    await login(page, USERS.superadmin);
    await page.goto(`/admin/programs/${row.program_id}`);
    await expectNoServerError(page);
    await page.getByRole("tab", { name: "Semesters" }).or(page.getByRole("link", { name: "Semesters" })).or(page.getByRole("button", { name: "Semesters" })).first().click();
    await expect(page.getByText(/6 subject\(s\)/)).toHaveCount(2);

    await page.goto(`/admin/programs/${row.program_id}/subjects/${row.subject_id}`);
    await expectNoServerError(page);
    await expect(page.getByText("Programming in C").first()).toBeVisible();
    await expect(page.getByText("Unit 1 quiz").first()).toBeVisible();

    // the unit PDF and the lab manual stream through the protected media route
    for (const id of [row.unit_pdf, row.lab_pdf]) {
      const pdf = await page.request.get(`/api/content/media/${id}`);
      expect(pdf.status()).toBe(200);
      expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    }

    await page.goto(`/admin/coverage?program=${row.program_id}`);
    await expectNoServerError(page);
    await expect(page.getByText(/MCA1\d\d/).first()).toBeVisible();
  });

  test("every MCA unit quiz has enough questions and every block has an assignment", async () => {
    const r = await withDb(async (q) => (await q(`
      select
        (select count(*)::int from quizzes z join subjects s on s.id = z.subject_id join programs p on p.id = s.program_id
          where p.code = 'MCA' and z.quiz_type = 'chapter_end' and coalesce((z.selection_rules->>'count')::int, 0) < 5) as thin_quizzes,
        (select count(*)::int from modules m join subjects s on s.id = m.subject_id join programs p on p.id = s.program_id
          where p.code = 'MCA' and not exists (select 1 from assignments a join chapters c on c.id = a.chapter_id where c.module_id = m.id)) as modules_without_assignment`))[0]);
    expect(r.thin_quizzes).toBe(0);
    expect(r.modules_without_assignment).toBe(0);
  });
});
