import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { login } from "./helpers";
import { withDb } from "./db";

// After scripts/video-units: every unit of a reorganised subject holds its own lectures, notes and unit quiz, and
// the unit page shows them together (playlist, ELM card, end-of-unit quiz). Checked as the demo BBA student.
const PW = process.env.DEMO_PASSWORD ?? "";
const SUBJECTS = (process.env.UNIT_SUBJECTS ?? "BBC101").split(",");
const SHOTS = path.join(__dirname, "..", "..", "docs", "demo", "shots");
test.skip(!PW, "DEMO_PASSWORD not set");

for (const code of SUBJECTS) {
  test(`${code}: lectures sit in their units next to the notes and the unit quiz`, async ({ page }) => {
    test.setTimeout(180_000);
    const units = await withDb((q) => q(`select c.id, c.title, s.id subject_id,
        (select count(*)::int from content_items i where i.chapter_id = c.id and i.type = 'video' and i.deleted_at is null) videos,
        (select count(*)::int from content_items i where i.chapter_id = c.id and i.type in ('pdf', 'reading') and i.deleted_at is null) notes,
        (select count(*)::int from quizzes q where q.chapter_id = c.id and q.quiz_type = 'chapter_end') quizzes
      from chapters c join modules m on m.id = c.module_id join subjects s on s.id = m.subject_id where s.code = $1 order by m."order", c."order"`, [code]));
    expect(units.filter((u) => /^video lectures/i.test(u.title)), "no separate 'Video lectures' chapters").toHaveLength(0);
    for (const u of units) expect(u.notes, `${u.title} has notes`).toBeGreaterThan(0);
    const withVideos = units.filter((u) => u.videos > 0);
    expect(withVideos.length, "most units have lectures").toBeGreaterThanOrEqual(Math.ceil(units.length * 0.6));

    await login(page, "demo.bba.student1@srisriuniversity.edu.in", PW);
    await page.goto(`/student/subjects/${units[0].subject_id}`);
    await expect(page.getByText(/Unit 1/).first()).toBeVisible({ timeout: 30_000 });
    if (process.env.DEMO_SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `units-${code}-subject.png`), fullPage: false }); }

    const multi = withVideos.sort((a, b) => b.videos - a.videos)[0];
    await page.goto(`/student/subjects/${units[0].subject_id}/chapters/${multi.id}`);
    const playlist = page.getByTestId("lecture-playlist");
    await expect(playlist).toBeVisible({ timeout: 30_000 });
    await expect(playlist.getByRole("listitem")).toHaveCount(multi.videos);
    await expect(playlist).toContainText(/\d+ min/);
    await expect(page.getByText("End-of-chapter quiz")).toBeVisible();
    await expect(page.getByText(/study material/i).first()).toBeVisible();
    // The "Next: Unit n: …" button keeps its label inside, on a laptop and on a phone-width screen.
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const nextBtn = page.getByRole("link", { name: /^Next: / });
      await expect(nextBtn).toBeVisible();
      const fits = await nextBtn.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1);
      expect(fits, `next-chapter button text fits at ${width}px`).toBe(true);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    // Second lecture opens from the playlist.
    await playlist.getByRole("link").nth(1).click();
    await expect(playlist.getByRole("link").nth(1)).toHaveAttribute("aria-current", "true", { timeout: 30_000 });
    if (process.env.DEMO_SHOTS) await page.screenshot({ path: path.join(SHOTS, `units-${code}-unit.png`), fullPage: true });
  });
}
