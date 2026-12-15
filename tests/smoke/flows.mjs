// End-to-end flow checks over HTTP against seeded data (mutates demo data — re-run `pnpm db:seed` afterwards).
//   1. Signed payment webhook moves a SHORTLISTED applicant to FEE_PAID → ENROLLED (enrolment id, mentor, receipt)
//   2. Bad webhook signature is rejected
//   3. PDFs: receipt, ID card, hall ticket, degree certificate
//   4. REST API: API-key auth, scopes, public certificate verification
//   5. Hosted Edge Function job runs
import "dotenv/config";
import pg from "pg";
import { createHmac, createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(join(root, "apps", "web", "package.json"));
const { createServerClient } = require("@supabase/ssr");
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const one = async (sql, p = []) => (await q(sql, p))[0];

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "  ok  " : "  FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`); };

async function cookieFor(email) {
  const jar = new Map();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))) } });
  const { error } = await sb.auth.signInWithPassword({ email, password: "Ssu@2026!" });
  if (error) throw new Error(`${email}: ${error.message}`);
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}
async function getPdf(path, cookie) {
  const res = await fetch(BASE + path, { headers: { cookie }, redirect: "follow", signal: AbortSignal.timeout(120_000) });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get("content-type") ?? "", isPdf: buf.subarray(0, 4).toString() === "%PDF", bytes: buf.length };
}

// ---------------- 1. Payment webhook → enrolment ----------------
console.log("\n1. Admission fee via signed webhook");
const app = await one(`select a.*, p.code, p.fee_structure from applications a join programs p on p.id=a.program_id where a.status='SHORTLISTED' order by a.created_at limit 1`);
check("a SHORTLISTED application exists", !!app, app?.tracking_id);
if (app) {
  const amount = Number(app.fee_structure?.instalments?.[0]?.amount ?? 40000);
  let inv = await one(`select * from invoices where application_id=$1 order by created_at limit 1`, [app.id]);
  if (!inv) inv = await one(`insert into invoices(student_id, application_id, invoice_no, description, amount, due_at, status) values ($1,$2,$3,$4,$5, now()+interval '15 days','due') returning *`, [app.user_id, app.id, `INV-TEST-${Date.now()}`, `${app.code} admission fee`, amount]);
  const orderId = `order_mock_flow_${Date.now()}`;
  await q(`insert into payments(invoice_id, student_id, gateway, order_id, amount, status) values ($1,$2,'razorpay',$3,$4,'created')`, [inv.id, app.user_id, orderId, inv.amount]);

  const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: `pay_mock_flow_${Date.now()}`, order_id: orderId, amount: Math.round(Number(inv.amount) * 100), currency: "INR", status: "captured" } } } });
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || "mock";

  const bad = await fetch(`${BASE}/api/webhooks/payments`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": "deadbeef" }, body });
  check("webhook rejects a bad signature", bad.status === 401 || bad.status === 400 || bad.status === 403, `HTTP ${bad.status}`);

  const res = await fetch(`${BASE}/api/webhooks/payments`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": createHmac("sha256", secret).update(body).digest("hex") }, body, signal: AbortSignal.timeout(120_000) });
  check("webhook accepts a valid signature", res.ok, `HTTP ${res.status} ${(await res.text()).slice(0, 120)}`);

  const pay = await one(`select * from payments where order_id=$1`, [orderId]);
  check("payment captured with receipt number", pay?.status === "captured" && !!pay?.receipt_no, `${pay?.status} ${pay?.receipt_no ?? ""}`);
  const invAfter = await one(`select status from invoices where id=$1`, [inv.id]);
  check("invoice marked paid", invAfter?.status === "paid", invAfter?.status);
  const appAfter = await one(`select status from applications where id=$1`, [app.id]);
  check("application moved to ENROLLED", appAfter?.status === "ENROLLED", appAfter?.status);
  const enr = await one(`select e.*, (select count(*) from mentor_assignments m where m.student_id=e.student_id and m.active)::int mentors from enrolments e where e.application_id=$1`, [app.id]);
  check("enrolment created with SSU enrolment id", /^SSU\/OL\/[A-Z]+\/\d{4}\/\d{4}$/.test(enr?.enrolment_id ?? ""), enr?.enrolment_id);
  check("mentor auto-assigned", (enr?.mentors ?? 0) > 0);
  const trans = await q(`select to_status from status_transitions where entity_id=$1 order by created_at`, [app.id]);
  check("every transition logged", trans.some((t) => t.to_status === "FEE_PAID") && trans.some((t) => t.to_status === "ENROLLED"), trans.map((t) => t.to_status).join(" → "));

  // 3a. Receipt + ID card as that (now) student
  const email = (await one(`select email from profiles where id=$1`, [app.user_id])).email;
  const ck = await cookieFor(email);
  const receipt = await getPdf(`/api/receipts/${pay.id}`, ck);
  check("receipt PDF downloads", receipt.isPdf, `${receipt.status} ${receipt.bytes} bytes`);
  if (enr) { const idc = await getPdf(`/api/idcard/${enr.id}`, ck); check("ID card PDF downloads", idc.isPdf, `${idc.status} ${idc.bytes} bytes`); }
}

// ---------------- 3. Other PDFs ----------------
console.log("\n3. Documents");
const sched = await one(`select es.id, p.email from exam_schedules es join batch_semesters bs on bs.id=es.batch_semester_id join enrolments e on e.batch_id=bs.batch_id join profiles p on p.id=e.student_id join exam_registrations r on r.student_id=e.student_id limit 1`);
if (sched) { const ht = await getPdf(`/api/exam/hall-ticket/${sched.id}`, await cookieFor(sched.email)); check("hall ticket PDF downloads", ht.isPdf, `${sched.email} ${ht.status} ${ht.bytes} bytes`); }
const deg = await one(`select c.id, c.qr_token, p.email from certificates c join enrolments e on e.id=c.enrolment_id join profiles p on p.id=e.student_id where c.type='degree' limit 1`);
if (deg) { const cert = await getPdf(`/api/student/certificate/${deg.id}`, await cookieFor(deg.email)); check("degree certificate PDF downloads", cert.isPdf, `${cert.status} ${cert.bytes} bytes`); }
const other = await one(`select email from profiles where email='student05@srisriuniversity.edu.in'`);
if (deg && other) { const r = await fetch(`${BASE}/api/student/certificate/${deg.id}`, { headers: { cookie: await cookieFor(other.email) }, redirect: "manual" }); check("another student cannot download it", r.status === 404 || r.status === 403, `HTTP ${r.status}`); }

// ---------------- 4. REST API ----------------
console.log("\n4. REST API");
const key = `ssu_live_${randomBytes(16).toString("hex")}`;
await q(`insert into api_keys(name, key_hash, prefix, scopes) values ('flow-test', $1, $2, '{erp:read}')`, [createHash("sha256").update(key).digest("hex"), key.slice(0, 12)]);
const noKey = await fetch(`${BASE}/api/v1/students?limit=2`);
check("API rejects missing key", noKey.status === 401, `HTTP ${noKey.status}`);
const list = await fetch(`${BASE}/api/v1/students?limit=2`, { headers: { authorization: `Bearer ${key}` } });
const listJson = await list.json().catch(() => ({}));
check("API lists students with erp:read", list.ok && Array.isArray(listJson.data ?? listJson.students ?? listJson.items), `HTTP ${list.status}`);
const wrongScope = await fetch(`${BASE}/api/v1/results?batch_semester_id=00000000-0000-0000-0000-000000000000`, { headers: { authorization: `Bearer ${key}` } });
check("API enforces scopes (exam:read missing)", wrongScope.status === 403, `HTTP ${wrongScope.status}`);
await q(`delete from api_keys where name='flow-test'`);
if (deg) {
  const v = await fetch(`${BASE}/api/v1/certificates/verify/${deg.qr_token}`); const vj = await v.json();
  check("public certificate verification: valid token", v.ok && vj.valid === true, `${vj.name ?? ""} ${vj.program ?? ""}`);
  const v2 = await fetch(`${BASE}/api/v1/certificates/verify/nonexistent-token`); const v2j = await v2.json().catch(() => ({}));
  check("public certificate verification: unknown token invalid", v2j.valid === false, `HTTP ${v2.status}`);
}

// ---------------- 5. Hosted Edge Function ----------------
console.log("\n5. Edge Functions (hosted)");
const fnRes = await fetch(`${process.env.SUPABASE_URL}/functions/v1/jobs-reminders`, { method: "POST", headers: { "content-type": "application/json", "x-job-secret": process.env.JOB_SECRET ?? "", apikey: process.env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${process.env.SUPABASE_PUBLISHABLE_KEY}` }, body: "{}", signal: AbortSignal.timeout(60_000) }).catch((e) => ({ ok: false, status: e.message, text: async () => "" }));
check("jobs-reminders runs on Supabase", fnRes.ok, `HTTP ${fnRes.status} ${(await fnRes.text()).slice(0, 160)}`);
const fnNoSecret = await fetch(`${process.env.SUPABASE_URL}/functions/v1/jobs-reminders`, { method: "POST", headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${process.env.SUPABASE_PUBLISHABLE_KEY}` }, body: "{}" }).catch(() => ({ status: 0 }));
check("jobs-reminders refuses calls without the job secret", fnNoSecret.status === 401 || fnNoSecret.status === 403, `HTTP ${fnNoSecret.status}`);

await db.end();
console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
