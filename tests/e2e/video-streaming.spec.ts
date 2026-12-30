import { test, expect, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Lecture videos live on the SSU "OL Content" shared drive and stream through /api/content/media/<id>, which reads them
// with the Drive service account (GOOGLE_SERVICE_ACCOUNT_JSON). Each lecture has an in-video checkpoint quiz at 3:00.

const lecture = (code: string) =>
  withDb(async (q) => (await q(`
    select s.id as subject_id, c.id as chapter_id, ci.id as item_id, z.id as quiz_id
    from subjects s join modules m on m.subject_id = s.id join chapters c on c.module_id = m.id
    join content_items ci on ci.chapter_id = c.id and ci.type = 'video'
    join quizzes z on z.content_item_id = ci.id and z.is_embedded_in_video
    where s.code = $1 order by m.order, ci.order limit 1`, [code]))[0]);

test.describe("Lecture streaming and in-video quizzes", () => {
  test("the media route streams a Drive lecture in byte ranges", async ({ page }) => {
    const bba = await lecture("BBC102");
    const mca = await lecture("MCA101");
    await login(page, USERS.superadmin);
    for (const l of [bba, mca]) {
      const res = await page.request.get(`/api/content/media/${l.item_id}`, { headers: { Range: "bytes=0-1023" } });
      expect(res.status(), `lecture ${l.item_id} should stream from Drive (is the service account a member of OL Content?)`).toBe(206);
      expect(res.headers()["content-range"]).toMatch(/^bytes 0-1023\//);
      expect((await res.body()).subarray(4, 8).toString()).toBe("ftyp"); // an MP4 container
    }
  });

  test("the lecture pauses at its checkpoint, takes the answers and then continues", async ({ page }) => {
    const l = await lecture("BBC102");
    expect(l, "a BBC102 lecture with a checkpoint").toBeTruthy();
    const cp = await withDb(async (q) => (await q(`select video_timestamp, array_length(question_ids, 1) as n from quizzes where id = $1`, [l.quiz_id]))[0]);
    expect(cp.n).toBe(2);

    // Serve a short local test video in place of the Drive file, so this runs whether or not Drive is reachable.
    const video = fs.readFileSync(path.join(__dirname, "fixtures", "test-lecture.webm"));
    await page.route(`**/api/content/media/${l.item_id}`, async (route: Route) => {
      const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers()["range"] ?? "");
      if (!m) return route.fulfill({ status: 200, body: video, headers: { "Content-Type": "video/webm", "Accept-Ranges": "bytes" } });
      const start = Number(m[1]), end = m[2] ? Math.min(Number(m[2]), video.length - 1) : video.length - 1;
      return route.fulfill({ status: 206, body: video.subarray(start, end + 1),
        headers: { "Content-Type": "video/webm", "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${video.length}` } });
    });

    await login(page, USERS.student);
    await page.goto(`/student/subjects/${l.subject_id}/chapters/${l.chapter_id}?item=${l.item_id}`);
    await expectNoServerError(page);
    const el = page.locator("video").first();
    await expect(el).toBeVisible();
    await page.waitForFunction(() => (document.querySelector("video")?.duration ?? 0) > 200);

    // play from just before the checkpoint
    await el.evaluate((v: HTMLVideoElement, t: number) => { v.muted = true; v.currentTime = t - 2; void v.play().catch(() => {}); }, Number(cp.video_timestamp));
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Answer to continue the video.")).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => el.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await expect(dialog.getByRole("radiogroup")).toHaveCount(2);

    try {
      for (const g of await dialog.getByRole("radiogroup").all()) await g.getByRole("radio").first().click();
      await dialog.getByRole("button", { name: "Submit answer" }).click();
      await expect(dialog.getByText(/Score \d+ \/ 2/)).toBeVisible({ timeout: 45_000 });
      const attempts = await withDb(async (q) => (await q(`select count(*)::int as n from quiz_attempts a join profiles p on p.id = a.student_id where a.quiz_id = $1 and p.email = $2`, [l.quiz_id, USERS.student]))[0].n);
      expect(attempts).toBeGreaterThan(0);

      await dialog.getByRole("button", { name: "Continue video" }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(() => el.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > Number(v.dataset.t ?? 0))).toBe(true);
    } finally {
      await withDb((q) => q(`delete from quiz_attempts where quiz_id = $1 and student_id = (select id from profiles where email = $2)`, [l.quiz_id, USERS.student]));
    }
  });
});
