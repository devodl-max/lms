import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { login, USERS, expectNoServerError } from "./helpers";
import { withDb } from "./db";

// Stage 18 — dashboards & analytics as charts: right numbers, readable by everyone, honest when empty.

test("admin dashboard: admissions funnel and at-risk count match the database", async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto("/admin");
  await expectNoServerError(page);
  if (process.env.NEXT_PUBLIC_ADMISSIONS_ENABLED !== "true") {
    // Admission module archived: no funnel card; the at-risk count still matches the database.
    await expect(page.getByTestId("admissions-funnel")).toHaveCount(0);
    const risk = await withDb(async (q) => (await q(`select count(*)::int n from enrolments e, lateral (select dropout_risk(e.student_id) r) x where e.status in ('ACTIVE','ENROLLED') and x.r->>'level' <> 'low'`))[0].n);
    await expect(page.getByText("At-risk learners").locator("..")).toContainText(String(risk));
    return;
  }
  const funnel = page.getByTestId("admissions-funnel");
  await expect(funnel.getByTestId("chart")).toBeVisible();
  await funnel.getByText("Show data").click();
  const cells = await funnel.locator("tbody tr").evaluateAll((rows) => rows.map((r) => Number((r.children[1] as HTMLElement).innerText.replace(/,/g, ""))));
  expect(cells).toHaveLength(5);
  for (let i = 1; i < cells.length; i++) expect(cells[i]).toBeLessThanOrEqual(cells[i - 1]); // a funnel only narrows
  const enrolled = await withDb(async (q) => (await q(`select count(*)::int n from applications where status = 'ENROLLED' and created_at >= date_trunc('year', now())`))[0].n);
  expect(cells[4]).toBe(enrolled);

  const atRisk = await withDb(async (q) => (await q(`select count(*)::int n from enrolments e, lateral (select dropout_risk(e.student_id) r) x where e.status in ('ACTIVE','ENROLLED') and x.r->>'level' <> 'low'`))[0].n);
  await expect(page.getByText("At-risk learners").locator("..")).toContainText(String(atRisk));
});

test("a graduate sees SGPA by semester as a chart with the same numbers in a table", async ({ page }) => {
  await login(page, USERS.graduate);
  await page.goto("/student/results");
  const chart = page.getByTestId("sgpa-chart");
  await expect(chart.getByTestId("chart")).toBeVisible();
  await chart.getByText("Show data").click();
  const rows = await chart.locator("tbody tr").count();
  const published = await withDb(async (q) => (await q(`select count(*)::int n from semester_results sr join enrolments e on e.id = sr.enrolment_id join profiles p on p.id = e.student_id where p.email = $1 and sr.published_at is not null`, [USERS.graduate]))[0].n);
  expect(rows).toBe(published);
});

test("charts are described for screen readers and pass axe in dark mode (failure path: no sight, no light)", async ({ page, context }) => {
  await context.addInitScript(() => { try { localStorage.setItem("ssu-theme", "dark"); } catch { /* ignore */ } });
  await login(page, USERS.admin);
  await page.goto("/admin");
  const fig = page.getByTestId("chart").first();
  await expect(fig.locator("figcaption")).toHaveText(/\S+\. .+/); // title + spoken summary
  await expect(fig.locator("> div[aria-hidden='true']")).toHaveCount(1); // the SVG itself is not read out
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});

test("no results yet: no empty chart, a plain message instead (failure path)", async ({ page }) => {
  await login(page, USERS.student);
  await page.goto("/student/results");
  await expect(page.getByTestId("sgpa-chart")).toHaveCount(0);
  await expect(page.getByText("No results published yet")).toBeVisible();
});
