import { test, expect, request as pwRequest } from "@playwright/test";
import { login, USERS, PASSWORD, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 6 — Subject → Module → Chapter learning: course order, completion, unlock rules, and their enforcement.
test.describe.configure({ mode: "serial" });

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const tag = `s6-${Date.now()}`;
type Ids = { student: string; subject: string; ch1: string; ch2: string; ch3: string; reading2: string; video2: string; pdf3: string; quiz2: string };
let ids: Ids;
let videoBefore: { watch_seconds: number; completed: boolean; last_position: number } | null = null;

let setAside: string[] = [];
test.beforeAll(async () => {
  ids = await withDb(async (q) => {
    const [st] = await q(`select id from profiles where email = $1`, [USERS.student]);
    const [subj] = await q(`select s.id from subjects s join programs p on p.id = s.program_id where p.code = 'MBA' and s.code = 'MBA101'`);
    const ch = await q(`select c.id, c.title from chapters c join modules m on m.id = c.module_id where m.subject_id = $1 order by m."order", c."order" limit 3`, [subj.id]);
    const item = async (chapter: string, type: string) => (await q(`select id from content_items where chapter_id = $1 and type = $2 and published_at is not null order by "order" limit 1`, [chapter, type]))[0].id as string;
    const [quiz] = await q(`select id from quizzes where chapter_id = $1 and published and not is_embedded_in_video limit 1`, [ch[1].id]);
    return { student: st.id, subject: subj.id, ch1: ch[0].id, ch2: ch[1].id, ch3: ch[2].id, reading2: await item(ch[1].id, "reading"), video2: await item(ch[1].id, "video"), pdf3: await item(ch[2].id, "pdf"), quiz2: quiz.id };
  });
  videoBefore = await withDb(async (q) => (await q(`select watch_seconds, completed, last_position from content_progress where student_id = $1 and content_item_id = $2`, [ids.student, ids.video2]))[0] as typeof videoBefore ?? null);
  // Start from a known state: chapter 2's reading not done, its quiz not passed. A pass already in the demo
  // data is set aside (passed = false) and restored in afterAll.
  await withDb((q) => q(`delete from content_progress where student_id = $1 and content_item_id = $2`, [ids.student, ids.reading2]));
  setAside = await withDb(async (q) => (await q(`update quiz_attempts set passed = false where student_id = $1 and quiz_id = $2 and passed and coalesce(answers ->> 'tag', '') = '' returning id`, [ids.student, ids.quiz2])).map((r: { id: string }) => r.id));
});

test.afterAll(async () => {
  await withDb(async (q) => {
    await q(`delete from quiz_attempts where student_id = $1 and answers ->> 'tag' = $2`, [ids.student, tag]);
    if (setAside.length) await q(`update quiz_attempts set passed = true where id = any($1)`, [setAside]);
    await q(`delete from content_progress where student_id = $1 and content_item_id = any($2)`, [ids.student, [ids.reading2, ids.pdf3]]);
    if (videoBefore) await q(`update content_progress set watch_seconds = $3, completed = $4, last_position = $5 where student_id = $1 and content_item_id = $2`, [ids.student, ids.video2, videoBefore.watch_seconds, videoBefore.completed, videoBefore.last_position]);
    else await q(`delete from content_progress where student_id = $1 and content_item_id = $2`, [ids.student, ids.video2]);
  });
});

async function studentApi() {
  const ctx = await pwRequest.newContext();
  const res = await ctx.post(`${SUPA}/auth/v1/token?grant_type=password`, { headers: { apikey: KEY }, data: { email: USERS.student, password: PASSWORD } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const token = (await res.json()).access_token as string;
  return { ctx, headers: { apikey: KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" } };
}

test("learner continues in course order, marks notes done, and passing the quiz unlocks the next chapter", async ({ page }) => {
  await login(page, USERS.student);
  await page.goto(`/student/subjects/${ids.subject}`);
  await expectNoServerError(page);
  // "Continue" points at the first open, unfinished chapter in module → chapter order (chapter 2 of module 1).
  await expect(page.getByRole("link", { name: /^Continue:/ })).toHaveAttribute("href", new RegExp(`/chapters/${ids.ch2}$`));
  await expect(page.getByText("slow learner")).toHaveCount(0); // pace is worded neutrally for learners

  await page.goto(`/student/subjects/${ids.subject}/chapters/${ids.ch2}`);
  await expect(page.getByTestId("unlock-hint")).toContainText(/Pass “.+” \(\d+% or more\) to unlock/);
  const header = page.locator("h1").locator("..");
  const before = Number((await header.textContent())!.match(/(\d+) of \d+ items done/)![1]);
  const reading = page.locator(`#item-${ids.reading2}`);
  await reading.evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await reading.getByRole("button", { name: "Mark as done" }).click();
  await expect(reading.getByRole("button", { name: "Done" })).toHaveAttribute("aria-pressed", "true");
  await expect(header).toContainText(`${before + 1} of`);
  expect(await withDb(async (q) => (await q(`select completed from content_progress where student_id = $1 and content_item_id = $2`, [ids.student, ids.reading2]))[0]?.completed)).toBe(true);

  // Passing chapter 2's quiz opens chapter 3.
  await page.goto(`/student/subjects/${ids.subject}/chapters/${ids.ch3}`);
  await expect(page.getByText("This chapter is locked")).toBeVisible();
  await withDb((q) => q(`insert into quiz_attempts (quiz_id, student_id, question_ids, answers, score, max_score, passed, submitted_at) values ($1, $2, '{}', jsonb_build_object('tag', $3::text), 8, 10, true, now())`, [ids.quiz2, ids.student, tag]));
  await page.reload();
  await expect(page.getByText("This chapter is locked")).toHaveCount(0);
  await expect(page.locator("h1")).toBeVisible();
});

test("a locked chapter cannot be opened, quizzed or progressed — in the UI or over the API (failure path)", async ({ page }) => {
  await withDb((q) => q(`delete from quiz_attempts where student_id = $1 and answers ->> 'tag' = $2`, [ids.student, tag])); // chapter 3 locked again
  await login(page, USERS.student);
  await page.goto(`/student/subjects/${ids.subject}/chapters/${ids.ch3}`);
  await expect(page.getByText("This chapter is locked")).toBeVisible();
  await expect(page.getByText(/Unlock rule:/)).toBeVisible();
  const [quiz3] = await withDb((q) => q(`select id from quizzes where chapter_id = $1 and published and not is_embedded_in_video limit 1`, [ids.ch3]));
  await page.goto(`/student/quizzes/${quiz3.id}`);
  await expect(page.getByTestId("quiz-locked")).toBeVisible();
  await expect(page.getByRole("button", { name: /start quiz/i })).toHaveCount(0);

  // Direct API write as the student is refused by the database guard.
  const { ctx, headers } = await studentApi();
  const res = await ctx.post(`${SUPA}/rest/v1/content_progress?on_conflict=student_id,content_item_id`, {
    headers: { ...headers, Prefer: "resolution=merge-duplicates" },
    data: { student_id: ids.student, content_item_id: ids.pdf3, completed: true },
  });
  expect(res.status()).toBeGreaterThanOrEqual(400);
  expect(await res.text()).toMatch(/locked/i);
  await ctx.dispose();
});

test("a video cannot be marked watched without watch time, and unlock status of others cannot be probed (failure path)", async () => {
  const { ctx, headers } = await studentApi();
  const res = await ctx.post(`${SUPA}/rest/v1/content_progress?on_conflict=student_id,content_item_id`, {
    headers: { ...headers, Prefer: "resolution=merge-duplicates,return=representation" },
    data: { student_id: ids.student, content_item_id: ids.video2, completed: true, watch_seconds: 5, last_position: 600 },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  if (!videoBefore?.completed) expect((await res.json())[0].completed).toBe(false);

  // Another student has a faculty override on chapter 3; asking about them returns the caller's own (locked) state.
  const [other] = await withDb((q) => q(`select e.student_id from enrolments e join profiles p on p.id = e.student_id where p.email <> $1 and e.batch_id = (select batch_id from enrolments where student_id = $2 limit 1) limit 1`, [USERS.student, ids.student]));
  await withDb((q) => q(`insert into chapter_unlocks (chapter_id, student_id, reason) values ($1, $2, $3) on conflict do nothing`, [ids.ch3, other.student_id, tag]));
  try {
    const probe = await ctx.post(`${SUPA}/rest/v1/rpc/chapter_unlocked`, { headers, data: { p_chapter_id: ids.ch3, p_student_id: other.student_id } });
    const mine = await ctx.post(`${SUPA}/rest/v1/rpc/chapter_unlocked`, { headers, data: { p_chapter_id: ids.ch3 } });
    expect(await mine.json()).toBe(false);
    expect(await probe.json()).toBe(false);
  } finally {
    await withDb((q) => q(`delete from chapter_unlocks where reason = $1`, [tag]));
    await ctx.dispose();
  }
});
