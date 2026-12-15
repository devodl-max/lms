// Role-by-role smoke crawl of every page in the app against seeded data.
// Signs in through Supabase Auth using @supabase/ssr itself (so cookies match the browser exactly),
// resolves dynamic route params from the database, fetches each page and reports non-2xx / error pages.
//
//   node tests/smoke/crawl.mjs                 # all roles
//   node tests/smoke/crawl.mjs student faculty # selected roles
//   BASE_URL=http://localhost:3100 node tests/smoke/crawl.mjs
import "dotenv/config";
import pg from "pg";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(join(root, "apps", "web", "package.json"));
const { createServerClient } = require("@supabase/ssr");

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASSWORD = process.env.E2E_PASSWORD ?? "Ssu@2026!";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0] ?? {};

async function signIn(email) {
  const jar = new Map();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))) },
  });
  const { data, error } = await sb.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign-in ${email}: ${error.message}`);
  return { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), userId: data.user.id };
}

// ---------- dynamic ids ----------
const ids = {
  ...(await one(`select s.id subject, c.id chapter from subjects s join modules m on m.subject_id=s.id join chapters c on c.module_id=m.id join programs p on p.id=s.program_id where p.code='MBA' order by s.code, m."order", c."order" limit 1`)),
  quiz: (await one(`select q.id from quizzes q join chapters c on c.id=q.chapter_id where not q.is_embedded_in_video order by q.created_at limit 1`)).id,
  assignment: (await one(`select a.id from assignments a join subjects s on s.id=a.subject_id where s.code like 'MBA%' order by a.due_at limit 1`)).id,
  thread: (await one(`select t.id from forum_threads t join subjects s on s.id=t.subject_id where s.code like 'MBA%' limit 1`)).id,
  application: (await one(`select id from applications where status='APPLICANT' limit 1`)).id,
  tracking: (await one(`select tracking_id from applications where status='SHORTLISTED' limit 1`)).tracking_id,
  enrolment: (await one(`select id from enrolments where status='ACTIVE' limit 1`)).id,
  program: (await one(`select id from programs where code='MBA'`)).id,
  batch: (await one(`select b.id from batches b join programs p on p.id=b.program_id where p.code='MBA' and intake_label='Jul-2026'`)).id,
  schedule: (await one(`select id from exam_schedules limit 1`)).id,
  exam: (await one(`select id from exams order by starts_at limit 1`)).id,
  evaluation: (await one(`select e.id from evaluations e join profiles p on p.id=e.evaluator_id where p.email='evaluator.meera@srisriuniversity.edu.in' limit 1`)).id,
  attempt: (await one(`select id from exam_attempts limit 1`)).id,
  session: (await one(`select s.id from sessions s where s.faculty_id = (select id from profiles where email='faculty.anjali@srisriuniversity.edu.in') order by starts_at limit 1`)).id,
  paper: (await one(`select id from papers limit 1`)).id,
  token: (await one(`select qr_token from certificates where type='degree' limit 1`)).qr_token,
  slug: "privacy-policy",
  mentor: (await one(`select id from profiles where email='mentor.suresh@srisriuniversity.edu.in'`)).id,
  submission: (await one(`select s.similarity_report_url from submissions s join assignments a on a.id=s.assignment_id join subject_faculty sf on sf.subject_id=a.subject_id join profiles p on p.id=sf.faculty_id where p.email='faculty.anjali@srisriuniversity.edu.in' and s.similarity_report_url is not null limit 1`)).similarity_report_url?.split('/').pop(),
};
ids.group = (await one(`select g.id from groups g join group_members gm on gm.group_id=g.id join profiles p on p.id=gm.user_id where p.email='student05@srisriuniversity.edu.in' limit 1`)).id;
ids.mentee = (await one(`select student_id from mentor_assignments where mentor_id=$1 limit 1`, [ids.mentor])).student_id;
ids.payStudent = (await one(`select student_id from invoices limit 1`)).student_id;

const R = {
  public: ["/", "/login", "/forgot-password", "/help", "/sitemap", "/privacy", "/server-location", "/policies", `/policies/${ids.slug}`, "/status", "/verify", `/verify/${ids.token}`, "/api/health", "/api/status"],
  student: ["/student", "/student/subjects", `/student/subjects/${ids.subject}`, `/student/subjects/${ids.subject}/chapters/${ids.chapter}`, "/student/classes", "/student/assignments", `/student/assignments/${ids.assignment}`, `/student/quizzes/${ids.quiz}`, "/student/exams", "/student/results", "/student/forums", `/student/forums/${ids.thread}`, "/student/groups", `/student/groups/${ids.group}`, "/student/journal", "/student/mentor", "/student/fees", "/student/calendar", "/student/certificates", "/student/support", "/student/feedback", "/student/announcements", "/me/profile", "/me/notifications", "/me/security"],
  faculty: ["/faculty", "/faculty/subjects", `/faculty/subjects/${ids.subject}`, "/faculty/questions", "/faculty/quizzes", "/faculty/quizzes/new", `/faculty/quizzes/${ids.quiz}`, "/faculty/assignments", "/faculty/assignments/new", `/faculty/assignments/${ids.assignment}`, `/faculty/assignments/${ids.assignment}/submissions`, "/faculty/papers", "/faculty/papers/new", `/faculty/papers/${ids.paper}`, `/faculty/papers/${ids.paper}/print`, "/faculty/evaluation", "/faculty/sessions", `/faculty/sessions/${ids.session}`, `/faculty/sessions/${ids.session}/attendance`, "/faculty/forums", `/faculty/forums/${ids.thread}`, "/faculty/announcements", "/faculty/analytics", `/faculty/turnitin/mock/${ids.submission}`],
  admin: ["/admin", "/admin/admissions", `/admin/admissions/${ids.application}`, "/admin/students", `/admin/students/${ids.enrolment}`, "/admin/students/import", "/admin/programs", "/admin/programs/new", `/admin/programs/${ids.program}`, "/admin/batches", `/admin/batches/${ids.batch}`, "/admin/timetable", "/admin/exams", `/admin/exams/${ids.schedule}`, "/admin/results", "/admin/results/degrees", "/admin/fees", "/admin/fees/payments", "/admin/fees/refunds", `/admin/fees/students/${ids.payStudent}`, "/admin/mentors", `/admin/mentors/${ids.mentor}`, "/admin/users", "/admin/users/api-keys", "/admin/announcements", "/admin/announcements/templates", "/admin/reports", "/admin/compliance", "/admin/compliance/documents", "/admin/compliance/reviews", "/admin/compliance/retention", "/admin/audit", "/admin/support", "/admin/settings"],
  mentor: ["/mentor", "/mentor/learners", `/mentor/learners/${ids.mentee}`, "/mentor/interactions", "/mentor/chat", "/mentor/sessions"],
  evaluator: ["/evaluator", "/evaluator/scripts", `/evaluator/scripts/${ids.evaluation}`],
  proctor: ["/proctor", "/proctor/incidents", `/proctor/attempts/${ids.attempt}`],
};
const LOGIN = { student: "student05@srisriuniversity.edu.in", faculty: "faculty.anjali@srisriuniversity.edu.in", admin: "admin.olcell@srisriuniversity.edu.in", mentor: "mentor.suresh@srisriuniversity.edu.in", evaluator: "evaluator.meera@srisriuniversity.edu.in", proctor: "proctor.ravi@srisriuniversity.edu.in" };

const ERROR_MARKERS = [/Something went wrong/, /Application error/, /Internal Server Error/, /__next_error__/, /"digest":"/];
const roles = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(R);
const failures = [];
let total = 0;

for (const role of roles) {
  const auth = role === "public" ? { cookie: "" } : await signIn(LOGIN[role]);
  console.log(`\n== ${role}${LOGIN[role] ? ` (${LOGIN[role]})` : ""}`);
  for (const path of R[role]) {
    if (path.includes("undefined")) { failures.push({ role, path, why: "no seed id" }); console.log(`  SKIP  ${path} (missing seed id)`); continue; }
    total++;
    const t = Date.now();
    let status, body = "", loc = "";
    try {
      const res = await fetch(BASE + path, { headers: { cookie: auth.cookie }, redirect: "manual", signal: AbortSignal.timeout(120_000) });
      status = res.status; loc = res.headers.get("location") ?? ""; body = await res.text();
    } catch (e) { status = "ERR"; body = e.message; }
    const ms = Date.now() - t;
    const marker = ERROR_MARKERS.find((re) => re.test(body));
    const notFound = status === 404;
    const expectedRedirect = /^\/apply\/status\/[^/]+$/.test(path) && /error=verify/.test(loc); // tracker requires applicant verification by design
    const bad = !expectedRedirect && (status === "ERR" || status >= 500 || (status >= 300 && status < 400 && /\/login|denied=1/.test(loc)) || marker || notFound);
    console.log(`  ${bad ? "FAIL" : " ok "}  ${String(status).padEnd(3)} ${String(ms).padStart(5)}ms  ${path}${loc ? `  -> ${loc}` : ""}${marker ? `  [${marker.source}]` : ""}${notFound ? "  [not found]" : ""}`);
    if (bad) failures.push({ role, path, status, loc, why: marker?.source ?? (notFound ? "not found" : String(status)) });
  }
}
await db.end();
console.log(`\n${total - failures.filter((f) => f.why !== "no seed id").length}/${total} pages OK`);
if (failures.length) { console.log("Failures:"); failures.forEach((f) => console.log(`  [${f.role}] ${f.path} — ${f.why}${f.loc ? ` -> ${f.loc}` : ""}`)); process.exitCode = 1; }
