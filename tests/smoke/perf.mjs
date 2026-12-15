// Server response time (TTFB) per key page, signed in as each role; 5 samples each, median reported.
//   node tests/smoke/perf.mjs
import { execFileSync } from "node:child_process";
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PAGES = {
  anon: ["/", "/login", "/help", "/forgot-password", "/verify"],
  "student05@srisriuniversity.edu.in": ["/student", "/student/subjects", "/student/classes", "/student/results", "/student/fees"],
  "faculty.anjali@srisriuniversity.edu.in": ["/faculty", "/faculty/analytics"],
  "admin.olcell@srisriuniversity.edu.in": ["/admin", "/admin/admissions", "/admin/students", "/admin/reports"],
};
const out = [];
for (const [who, paths] of Object.entries(PAGES)) {
  const cookie = who === "anon" ? "" : execFileSync(process.execPath, [new URL("./session-cookie.mjs", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"), who], { encoding: "utf8" });
  for (const p of paths) {
    const t = [];
    for (let i = 0; i < 5; i++) {
      const get = () => fetch(BASE + p, { headers: { ...(cookie ? { cookie } : {}), connection: "close" }, redirect: "manual" }).then((r) => r.text());
      const s = performance.now();
      await get().catch(() => get()); // one retry on a dropped keep-alive socket
      t.push(performance.now() - s);
    }
    t.sort((a, b) => a - b);
    out.push({ who: who.split("@")[0], page: p, median_ms: Math.round(t[2]), max_ms: Math.round(t[4]) });
  }
}
console.table(out);
