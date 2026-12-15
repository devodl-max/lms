// Captures screenshots of the built use cases from the running app (localhost:3100).
const path = require("path");
const fs = require("fs");
const { createRequire } = require("module");
const req = createRequire("C:/Users/user/.gemini/antigravity-ide/scratch/ODL_LMS/package.json");
const { chromium } = req("@playwright/test");

const BASE = "http://localhost:3100";
const OUT = path.join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });
const PW = "Ssu@2026!";
const D = "@srisriuniversity.edu.in";
const only = process.argv[2] ? process.argv[2].split(",") : null;

async function login(page, email) {
  await page.goto(BASE + "/login?tab=staff");
  const form = page.locator("form").filter({ has: page.locator('input[name="password"]') }).last();
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(PW);
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 90_000 });
}
async function firstHref(page, url, prefix, extra = "") {
  await page.goto(BASE + url, { waitUntil: "load", timeout: 90_000 });
  const hrefs = await page.locator(`a[href^="${prefix}"]`).evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  const re = new RegExp("^" + prefix.replace(/[/]/g, "\\/") + "(?!new)[^/?#]+" + extra + "(\\?.*)?$");
  return hrefs.find((h) => re.test(h)) ?? null;
}
async function shot(page, name, url, opts = {}) {
  if (only && !only.includes(name)) return;
  try {
    if (url) await page.goto(BASE + url, { waitUntil: "load", timeout: 90_000 });
    if (opts.before) await opts.before(page);
    await page.waitForTimeout(opts.wait ?? 1200);
    await page.screenshot({ path: path.join(OUT, name + ".png") });
    console.log("ok  ", name, url ?? "");
  } catch (e) { console.log("FAIL", name, url, e.message.split("\n")[0]); }
}

(async () => {
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  const ctx = async () => browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light", permissions: ["camera", "microphone"] });

  // Public / sign-in
  { const c = await ctx(); const p = await c.newPage();
    await shot(p, "01-login", "/login");
    await shot(p, "02-forgot", "/forgot-password");
    await c.close(); }

  // Admin
  { const c = await ctx(); const p = await c.newPage(); await login(p, "admin.olcell" + D);
    await shot(p, "10-admin-dash", "/admin");
    await shot(p, "11-admin-programs", "/admin/programs");
    const prog = await firstHref(p, "/admin/programs", "/admin/programs/");
    if (prog) {
      await shot(p, "12-admin-program", prog);
      const subj = await firstHref(p, prog, prog + "/subjects/");
      if (subj) await shot(p, "13-admin-subject-content", subj);
    }
    const PG = "/admin/programs/ee2ed9f9-b27b-4d97-8de6-547b6a117a65";
    await shot(p, "12b-admin-curriculum", PG + "?tab=curriculum");
    const subj2 = await firstHref(p, PG + "?tab=curriculum", PG + "/subjects/");
    if (subj2) await shot(p, "13-admin-subject-content", subj2);
    await shot(p, "16b-admin-analytics", "/admin/analytics?program=PGDBA", { wait: 2500 });
    await shot(p, "17b-admin-results", "/admin/results?program=ee2ed9f9-b27b-4d97-8de6-547b6a117a65&batch=b3df4929-dc36-461d-94d0-2f828fb16755&bs=1e3334e9-e91c-4f6b-91df-402797b33ed4", { wait: 2500 });
    await shot(p, "20b-admin-exams", "/admin/exams?program=ee2ed9f9-b27b-4d97-8de6-547b6a117a65&batch=1cd5c4fb-7943-46d4-8d8c-7b7f30b90cb3&bs=60475e8e-78b3-40f6-a1bf-95cf494d2214", { wait: 2000 });
    await shot(p, "14-admin-students", "/admin/students");
    await shot(p, "15-admin-import", "/admin/students/import");
    await shot(p, "16-admin-analytics", "/admin/analytics");
    await shot(p, "17-admin-results", "/admin/results");
    await shot(p, "18-admin-degrees", "/admin/results/degrees");
    await shot(p, "19-admin-compliance", "/admin/compliance");
    await shot(p, "20-admin-exams", "/admin/exams");
    await shot(p, "21-admin-audit", "/admin/audit");
    await c.close(); }

  // Faculty
  { const c = await ctx(); const p = await c.newPage(); await login(p, "faculty.anjali" + D);
    await shot(p, "30-faculty-dash", "/faculty");
    const s = await firstHref(p, "/faculty/subjects", "/faculty/subjects/");
    if (s) await shot(p, "31-faculty-content", s);
    await shot(p, "32-faculty-analytics", "/faculty/analytics");
    await shot(p, "33-faculty-quizzes", "/faculty/quizzes");
    await c.close(); }

  // Student — Semester 1 learner
  { const c = await ctx(); const p = await c.newPage(); await login(p, "arjun.sem1" + D);
    await shot(p, "40-student-dash", "/student");
    await shot(p, "41-student-subjects", "/student/subjects");
    const s = await firstHref(p, "/student/subjects", "/student/subjects/");
    if (s) {
      await shot(p, "42-student-subject", s);
      const ch = await firstHref(p, s, s + "/chapters/");
      if (ch) await shot(p, "43-student-chapter", ch, { wait: 2500 });
    }
    await shot(p, "44-student-exams", "/student/exams");
    const ex = await firstHref(p, "/student/exams", "/exam/", "\\/checks");
    if (ex) await shot(p, "45-exam-checks", ex, { wait: 5000 });
    await shot(p, "46-student-fees", "/student/fees");
    await c.close(); }

  // Student — Semester 2 learner (results processed)
  { const c = await ctx(); const p = await c.newPage(); await login(p, "kavya.sem2" + D);
    await shot(p, "47-student-results", "/student/results", { wait: 2500 });
    await c.close(); }

  // Graduate
  { const c = await ctx(); const p = await c.newPage(); await login(p, "student39" + D);
    await shot(p, "48-graduate-certs", "/student/certificates");
    await c.close(); }

  // Mentor / evaluator / proctor
  { const c = await ctx(); const p = await c.newPage(); await login(p, "mentor.suresh" + D);
    await shot(p, "50-mentor", "/mentor"); await c.close(); }
  { const c = await ctx(); const p = await c.newPage(); await login(p, "evaluator.meera" + D);
    await shot(p, "51-evaluator", "/evaluator/scripts"); await c.close(); }
  { const c = await ctx(); const p = await c.newPage(); await login(p, "proctor.ravi" + D);
    await shot(p, "52-proctor", "/proctor", { wait: 2500 }); await c.close(); }

  await browser.close();
})();
