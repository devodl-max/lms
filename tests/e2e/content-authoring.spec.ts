import { test, expect } from "@playwright/test";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Admin and faculty both author chapter content (text, video, live class); the learner sees it on the chapter page.
test.describe.configure({ mode: "serial" });
const tag = Date.now().toString().slice(-5);
let ids: { program: string; subject: string; chapter: string };

test.beforeAll(async () => {
  ids = await withDb(async (q) => (await q(`select s.program_id program, s.id subject, c.id chapter from subjects s join modules m on m.subject_id = s.id join chapters c on c.module_id = m.id where s.code = 'MBA101' order by m."order", c."order" limit 1`))[0]);
});
test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`delete from content_versions where content_item_id in (select id from content_items where title like $1)`, [`%Test${tag}%`]);
    await q(`delete from content_items where title like $1`, [`%Test${tag}%`]);
    await q(`delete from sessions where title like $1`, [`%Test${tag}%`]);
  });
});

test("admin adds a text note and a live class to a chapter from the programme builder", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await login(page, USERS.admin);
  await page.goto(`/admin/programs/${ids.program}?tab=curriculum`);
  await page.getByRole("link", { name: /Manage content/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`/admin/programs/${ids.program}/subjects/`));
  await expectNoServerError(page);

  await page.getByRole("button", { name: /^Content$/ }).click();
  await page.getByLabel("Type").selectOption("reading");
  await page.getByPlaceholder(/U1-/).fill(`U1-Admin Test${tag} note-09`);
  await page.getByLabel(/Text \(shown to students/).fill(`# Admin note ${tag}\n\nThis **text note** was written by the OL Cell.`);
  await page.getByRole("button", { name: /^Add content$/ }).click();
  const item = page.locator("li").filter({ hasText: `U1-Admin Test${tag} note-09` });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: /^Publish$/ }).click();
  await expect.poll(() => withDb(async (q) => (await q(`select published_at from content_items where title = $1`, [`U1-Admin Test${tag} note-09`]))[0]?.published_at), { timeout: 20_000 }).not.toBeNull();

  await page.getByRole("button", { name: /^Live class$/ }).click();
  await page.getByLabel("Title").fill(`Live class Test${tag}`);
  await page.getByRole("button", { name: /^Schedule$/ }).click();
  await expect(page.getByTestId("chapter-live-classes")).toContainText(`Live class Test${tag}`);
  const s = await withDb(async (q) => (await q(`select chapter_id, join_url, status from sessions where title = $1`, [`Live class Test${tag}`]))[0]);
  expect(s).toMatchObject({ chapter_id: ids.chapter, status: "scheduled" });
  expect(s.join_url).toMatch(/^https:\/\//);
});

test("faculty adds a recorded video to the same chapter", async ({ page }) => {
  await login(page, USERS.faculty);
  await page.goto(`/faculty/subjects/${ids.subject}`);
  await page.getByRole("button", { name: /^Content$/ }).click();
  await page.getByPlaceholder(/U1-/).fill(`U1-Faculty Test${tag} video-08`);
  await page.getByRole("tab", { name: /Source/ }).click();
  await page.getByPlaceholder("https://…").first().fill("https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8");
  await page.getByRole("button", { name: /^Add content$/ }).click();
  await expect(page.locator("li").filter({ hasText: `U1-Faculty Test${tag} video-08` })).toBeVisible();
});

test("the learner sees the text note and the live class on the chapter page", async ({ page }) => {
  await login(page, USERS.student);
  await page.goto(`/student/subjects/${ids.subject}/chapters/${ids.chapter}`);
  await expectNoServerError(page);
  await expect(page.getByTestId("chapter-live-class")).toContainText(`Live class Test${tag}`);
  await page.getByText(`U1-Admin Test${tag} note-09`).click();
  await expect(page.getByText(/was written by the OL Cell/)).toBeVisible();
});
