// Security probe: signs in as each role through the real API (PostgREST + Storage) and attempts things that
// role must NOT be able to do. Prints every attempt that unexpectedly succeeds. Read-mostly; writes are tagged
// and cleaned up. Usage: node scripts/security-probe.mjs   (exit 1 on any leak)
import { config } from "dotenv";
import pg from "pg";
config({ path: new URL("../.env", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1") });

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL, KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const uid = async (e) => (await q(`select id from profiles where email = $1`, [e]))[0]?.id;

async function token(email) {
  const r = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "Ssu@2026!" }) });
  return (await r.json()).access_token;
}
const H = (t) => ({ apikey: KEY, "Content-Type": "application/json", Prefer: "return=representation", ...(t ? { Authorization: `Bearer ${t}` } : {}) });
const rest = async (t, method, path, body) => {
  const r = await fetch(`${SUPA}/rest/v1/${path}`, { method, headers: H(t), body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch { /* empty */ }
  return { status: r.status, data };
};
const rows = (r) => (r.status < 300 && Array.isArray(r.data) ? r.data.length : 0);

const S05 = "student05@srisriuniversity.edu.in", S06 = "student06@srisriuniversity.edu.in";
const other = await uid(S06), me = await uid(S05);
const otherApp = (await q(`select id from applications where user_id = $1 limit 1`, [other]))[0]?.id;
const otherInv = (await q(`select id from invoices where student_id = $1 limit 1`, [other]))[0]?.id;
const otherDoc = (await q(`select file_ref from application_documents d join applications a on a.id = d.application_id where a.user_id <> $1 and file_ref is not null limit 1`, [me]))[0]?.file_ref;
const otherSub = (await q(`select file_ref from submissions where student_id <> $1 and file_ref is not null limit 1`, [me]))[0]?.file_ref;
const otherPhoto = (await q(`select name from storage.objects where bucket_id = 'exam-media' limit 1`))[0]?.name;
const otherCert = (await q(`select c.pdf_ref from certificates c join enrolments e on e.id = c.enrolment_id where e.student_id <> $1 and c.pdf_ref is not null limit 1`, [me]))[0]?.pdf_ref?.replace(/^certificates\//, "");
const unpublished = (await q(`select r.id from results r join enrolments e on e.id = r.enrolment_id where e.student_id = $1 and not r.published limit 1`, [me]))[0]?.id;

const tokens = { anon: null, student: await token(S05), faculty: await token("faculty.anjali@srisriuniversity.edu.in"), mentor: await token("mentor.suresh@srisriuniversity.edu.in"), evaluator: await token("evaluator.meera@srisriuniversity.edu.in") };
const leaks = [];
const expectNone = async (who, what, p) => { const r = await p; const n = typeof r === "number" ? r : rows(r); if (n > 0) leaks.push(`${who}: ${what} → ${n} row(s)`); };

for (const who of ["anon", "student"]) {
  const t = tokens[who];
  await expectNone(who, "read another learner's profile (PII)", rest(t, "GET", `profiles?id=eq.${other}&select=email,mobile,dob,aadhaar_ref`));
  await expectNone(who, "read another learner's application", rest(t, "GET", `applications?id=eq.${otherApp}&select=id,applicant`));
  await expectNone(who, "read another learner's invoice", rest(t, "GET", `invoices?id=eq.${otherInv}&select=id`));
  await expectNone(who, "read payments of others", rest(t, "GET", `payments?student_id=eq.${other}&select=id`));
  await expectNone(who, "read the question bank (answer keys)", rest(t, "GET", `question_bank?select=id,answer&limit=5`));
  await expectNone(who, "read other learners' exam attempts", rest(t, "GET", `exam_attempts?student_id=eq.${other}&select=id,answers`));
  await expectNone(who, "read someone else's activity log", rest(t, "GET", `activity_logs?user_id=neq.${me}&select=id&limit=5`));
  await expectNone(who, "read a classmate's contact details via directory", rest(t, "GET", `directory?id=eq.${other}&email=not.is.null&select=email`));
  await expectNone(who, "write own mentor log", rest(t, "POST", `mentor_interactions`, { mentor_id: me, student_id: me, channel: "call", note: "probe", occurred_at: new Date().toISOString() }));
  await expectNone(who, "read API keys", rest(t, "GET", `api_keys?select=id&limit=5`));
  await expectNone(who, "read mentor notes about other learners", rest(t, "GET", `mentor_interactions?student_id=neq.${me}&select=id&limit=5`));
  await expectNone(who, "read OTP codes", rest(t, "GET", `otp_codes?select=code&limit=5`));
  await expectNone(who, "read unpublished results", rest(t, "GET", `results?id=eq.${unpublished}&select=id`));
  await expectNone(who, "insert a payment", rest(t, "POST", `payments`, { invoice_id: otherInv, student_id: me, gateway: "offline", amount: 1, status: "captured" }));
  await expectNone(who, "insert a certificate", rest(t, "POST", `certificates`, { enrolment_id: (await q(`select id from enrolments where student_id = $1`, [me]))[0]?.id, type: "degree", qr_token: "probe" + Date.now(), valid: true }));
  await expectNone(who, "mark own invoice paid", rest(t, "PATCH", `invoices?student_id=eq.${me}`, { status: "paid" }));
  await expectNone(who, "change application status", rest(t, "PATCH", `applications?user_id=eq.${me}`, { status: "SHORTLISTED" }));
  await expectNone(who, "edit platform settings", rest(t, "PATCH", `platform_settings?key=eq.tagline`, { value: "pwned" }));
  await expectNone(who, "edit notification templates", rest(t, "PATCH", `notification_templates?key=eq.welcome`, { subject: "pwned" }));
  // Storage: another applicant's document / another learner's submission.
  for (const [bucket, path] of [["application-docs", otherDoc], ["submissions", otherSub], ["exam-media", otherPhoto], ["certificates", otherCert]]) {
    if (!path) continue;
    const r = await fetch(`${SUPA}/storage/v1/object/authenticated/${bucket}/${path}`, { headers: H(t) });
    if (r.ok) leaks.push(`${who}: download ${bucket}/${path.split("/").slice(0, 1)}/… (someone else's file)`);
  }
}
// Staff reach beyond their job.
await expectNone("faculty", "read OTP codes", rest(tokens.faculty, "GET", `otp_codes?select=code&limit=5`));
await expectNone("faculty", "read API keys", rest(tokens.faculty, "GET", `api_keys?select=id&limit=5`));
await expectNone("faculty", "edit platform settings", rest(tokens.faculty, "PATCH", `platform_settings?key=eq.tagline`, { value: "pwned" }));
await expectNone("faculty", "mark an invoice paid", rest(tokens.faculty, "PATCH", `invoices?id=eq.${otherInv}`, { status: "paid" }));
await expectNone("faculty", "publish a result", rest(tokens.faculty, "PATCH", `results?id=eq.${unpublished}`, { published: true }));
await expectNone("evaluator", "read learner profiles (blind marking)", rest(tokens.evaluator, "GET", `profiles?roles=cs.{student}&select=id,full_name&limit=5`));
await expectNone("evaluator", "link scripts to learners via exam_attempts", rest(tokens.evaluator, "GET", `exam_attempts?select=student_id&limit=5`));
await expectNone("mentor", "read applications", rest(tokens.mentor, "GET", `applications?select=id,applicant&limit=5`));
await expectNone("mentor", "edit an enrolment", rest(tokens.mentor, "PATCH", `enrolments?student_id=eq.${me}`, { status: "WITHDRAWN" }));

// Settings readable by anyone must not hold secrets.
const anonSettings = await rest(null, "GET", `platform_settings?select=key,value`);
for (const s of Array.isArray(anonSettings.data) ? anonSettings.data : []) if (/secret|key|token|password/i.test(JSON.stringify(s.value)) && !/^(join_button|tagline|branding|helpdesk|content_)/.test(s.key)) leaks.push(`anon: platform_settings.${s.key} readable and looks sensitive`);

// Undo anything a successful write did (should be nothing).
await q(`update platform_settings set value = to_jsonb('Best of East and West'::text) where key = 'tagline' and value = '"pwned"'::jsonb`);
await q(`update notification_templates set subject = 'Welcome to SSU Online – your enrolment ID {{enrolment_id}}' where key = 'welcome' and subject = 'pwned'`);
await q(`delete from certificates where qr_token like 'probe%'`);
await q(`delete from mentor_interactions where note = 'probe'`);
await db.end();
console.log(leaks.length ? "LEAKS:\n" + leaks.join("\n") : "no leaks");
process.exit(leaks.length ? 1 : 0);
