"use server";
import { z } from "zod";
import { fmtDateTime } from "@/lib/utils";
import { istLocalToIso } from "@/lib/timetable";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, appUrl, certificatePdf, fail, formObject, marksheetPdf, notifyUsers, ok, randomHex, sha256, uploadPdf, type ActionResult } from "../_components/p2-lib";
import type { Json } from "@/lib/db/types";

const uuid = z.string().uuid();

async function bsInfo(admin: Awaited<ReturnType<typeof adminCtx>>["admin"], bs: string) {
  const { data } = await admin.from("batch_semesters").select("id, batch_id, semester_id, results_published_at, batches(intake_label, program_id, programs(code, name, duration_semesters)), semesters(number)").eq("id", bs).maybeSingle();
  if (!data) return null;
  const b = data.batches as unknown as { intake_label: string; program_id: string; programs: { code: string; name: string; duration_semesters: number } };
  const s = data.semesters as unknown as { number: number };
  return { id: data.id, batch_id: data.batch_id, semester_id: data.semester_id, published_at: data.results_published_at, batch: b.intake_label, program_id: b.program_id, program: b.programs, number: s.number };
}

export async function computeResults(bs: string, publish: boolean): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  if (!uuid.safeParse(bs).success) return fail("Invalid semester");
  const info = await bsInfo(admin, bs);
  if (!info) return fail("Batch-semester not found");
  const { data: n, error } = await admin.rpc("process_results", { p_batch_semester_id: bs, p_publish: publish, p_actor: user.id });
  if (error) return fail(error.message);
  let notified = 0;
  if (publish) {
    const { data: srs } = await admin.from("semester_results").select("sgpa, enrolments(student_id)").eq("batch_semester_id", bs);
    for (const sr of srs ?? []) {
      const e = sr.enrolments as unknown as { student_id: string } | null;
      if (!e) continue;
      await notifyUsers(admin, [e.student_id], "result_published", { semester: info.number, sgpa: sr.sgpa ?? "-" }, { link: "/student/results" });
      notified++;
    }
    await admin.from("batch_semesters").update({ results_published_at: new Date().toISOString() }).eq("id", bs);
  }
  await audit(publish ? "admin.results.publish" : "admin.results.compute", "batch_semester", bs, { processed: n, notified });
  revalidatePath("/admin/results");
  return ok(publish ? `Published results for ${n} students; ${notified} notified` : `Computed results for ${n} students (preview, not published)`);
}

export async function runPromotion(bs: string): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  if (!uuid.safeParse(bs).success) return fail("Invalid semester");
  const info = await bsInfo(admin, bs);
  if (!info) return fail("Batch-semester not found");
  if (!info.published_at) return fail("Publish results before running promotion");
  const { data: before } = await admin.from("enrolments").select("id, student_id, status, current_semester").eq("batch_id", info.batch_id).eq("current_semester", info.number);
  const { data: n, error } = await admin.rpc("run_promotion", { p_batch_semester_id: bs, p_actor: user.id });
  if (error) return fail(error.message);
  const { data: enr } = await admin.from("enrolments").select("id, student_id, status, current_semester").eq("batch_id", info.batch_id);
  // Tell each learner the outcome: promoted (next semester open), backlog, or all semesters complete.
  const programName = info.program?.name ?? "your programme";
  const after = new Map((enr ?? []).map((e) => [e.id, e]));
  for (const b of before ?? []) {
    const a = after.get(b.id);
    if (!a || (a.status === b.status && a.current_semester === b.current_semester)) continue;
    if (a.current_semester > b.current_semester) await notifyUsers(admin, [a.student_id], "semester_promoted", { semester: a.current_semester, previous: b.current_semester, program: programName }, { link: "/student/subjects" });
    else if (a.status === "BACKLOG") {
      const { data: sr } = await admin.from("semester_results").select("backlogs").eq("enrolment_id", a.id).eq("batch_semester_id", bs).maybeSingle();
      await notifyUsers(admin, [a.student_id], "semester_backlog", { semester: info.number, backlogs: sr?.backlogs ?? 0, dues: "" }, { link: "/student/results" });
    } else if (a.status === "DEGREE_ELIGIBLE") await notifyUsers(admin, [a.student_id], "degree_eligible", { program: programName }, { link: "/student/certificates" });
  }
  const counts = (enr ?? []).reduce<Record<string, number>>((a, e) => ({ ...a, [e.status]: (a[e.status] ?? 0) + 1 }), {});
  await audit("admin.promotion.run", "batch_semester", bs, { processed: n, counts });
  revalidatePath("/admin/results");
  return ok(`Promotion engine processed ${n} students · ACTIVE/PROMOTED ${(counts.ACTIVE ?? 0) + (counts.PROMOTED ?? 0)} · BACKLOG ${counts.BACKLOG ?? 0} · DEGREE_ELIGIBLE ${counts.DEGREE_ELIGIBLE ?? 0}`, counts);
}

const overrideSchema = z.object({ outcome: z.enum(["promoted", "backlog"]), reason: z.string().min(5).max(500) });
export async function overrideOutcome(bs: string, enrolmentId: string, fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = overrideSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const info = await bsInfo(admin, bs);
  if (!info) return fail("Batch-semester not found");
  const { data: enr } = await admin.from("enrolments").select("id, current_semester, status").eq("id", enrolmentId).maybeSingle();
  if (!enr) return fail("Enrolment not found");
  const { error } = await admin.from("semester_results").update({ outcome: parsed.data.outcome, override_reason: parsed.data.reason }).eq("enrolment_id", enrolmentId).eq("batch_semester_id", bs);
  if (error) return fail(error.message);
  const reason = `Admin override: ${parsed.data.reason}`;
  if (parsed.data.outcome === "promoted") {
    if (info.number >= info.program.duration_semesters) {
      await admin.rpc("transition_enrolment", { p_enrolment_id: enrolmentId, p_to: "DEGREE_ELIGIBLE", p_reason: reason, p_actor: user.id });
    } else {
      if (enr.current_semester === info.number) await admin.from("enrolments").update({ current_semester: info.number + 1 }).eq("id", enrolmentId);
      await admin.rpc("transition_enrolment", { p_enrolment_id: enrolmentId, p_to: "PROMOTED", p_reason: reason, p_actor: user.id });
      await admin.rpc("transition_enrolment", { p_enrolment_id: enrolmentId, p_to: "ACTIVE", p_reason: `Semester ${info.number + 1} active (override)`, p_actor: user.id });
    }
  } else {
    if (enr.current_semester > info.number) await admin.from("enrolments").update({ current_semester: info.number }).eq("id", enrolmentId);
    await admin.rpc("transition_enrolment", { p_enrolment_id: enrolmentId, p_to: "BACKLOG", p_reason: reason, p_actor: user.id });
  }
  await audit("admin.results.override", "enrolment", enrolmentId, { bs, outcome: parsed.data.outcome, reason: parsed.data.reason });
  revalidatePath("/admin/results");
  return ok(`Outcome overridden to ${parsed.data.outcome}`);
}

export async function generateMarksheets(bs: string): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const info = await bsInfo(admin, bs);
  if (!info) return fail("Batch-semester not found");
  if (!info.published_at) return fail("Publish results first");
  const { data: srs } = await admin.from("semester_results").select("*, enrolments(id, enrolment_id, student_id)").eq("batch_semester_id", bs);
  if (!srs?.length) return fail("No semester results");
  const { data: subjects } = await admin.from("subjects").select("id, code, name, credits").eq("program_id", info.program_id).eq("semester_id", info.semester_id).order("code");
  const { data: results } = await admin.from("results").select("*").eq("batch_semester_id", bs);
  const studentIds = srs.map((s) => (s.enrolments as unknown as { student_id: string }).student_id);
  const { data: profiles } = await admin.from("profiles").select("id, full_name").in("id", studentIds);
  let n = 0; const errors: string[] = [];
  for (const sr of srs) {
    const e = sr.enrolments as unknown as { id: string; enrolment_id: string; student_id: string };
    try {
      const token = randomHex(16);
      const verifyUrl = `${appUrl()}/verify/${token}`;
      const rows = (subjects ?? []).map((s) => {
        const r = (results ?? []).find((x) => x.enrolment_id === e.id && x.subject_id === s.id);
        return { code: s.code, subject: s.name, credits: s.credits, internal: Number(r?.internal_marks ?? 0), external: Number(r?.external_marks ?? 0), total: Number(r?.total ?? 0), grade: r?.grade ?? "-", points: Number(r?.grade_points ?? 0) };
      });
      const { data: enrRow } = await admin.from("enrolments").select("cgpa").eq("id", e.id).single();
      const bytes = await marksheetPdf({ studentName: profiles?.find((p) => p.id === e.student_id)?.full_name ?? "Student", enrolmentId: e.enrolment_id, program: info.program.name, batch: info.batch, semester: info.number, rows, sgpa: Number(sr.sgpa ?? 0), cgpa: enrRow?.cgpa ?? undefined, result: (sr.backlogs ?? 0) > 0 ? `${sr.outcome ?? "backlog"} (${sr.backlogs} backlog)` : "PASS", issuedAt: new Date().toISOString(), qrToken: token, verifyUrl });
      const path = await uploadPdf(admin, "certificates", `${e.id}/marksheet-sem${info.number}.pdf`, bytes);
      await admin.from("certificates").delete().eq("enrolment_id", e.id).eq("type", "marksheet").contains("meta", { semester: info.number });
      const { error } = await admin.from("certificates").insert({ enrolment_id: e.id, type: "marksheet", pdf_ref: path, qr_token: token, sha256: sha256(bytes), issued_by: user.id, verification_url: verifyUrl, meta: { semester: info.number, batch_semester_id: bs, sgpa: sr.sgpa } as Json });
      if (error) throw new Error(error.message);
      await admin.from("semester_results").update({ marksheet_ref: path }).eq("id", sr.id);
      n++;
    } catch (err) {
      errors.push(`${e.enrolment_id}: ${(err as Error).message}`);
    }
  }
  await audit("admin.results.marksheets", "batch_semester", bs, { generated: n, errors: errors.length });
  revalidatePath("/admin/results");
  return n ? ok(`Generated ${n} marksheet(s)${errors.length ? `; ${errors.length} failed` : ""}`, { errors }) : fail(errors[0] ?? "Nothing generated");
}

/* ---------------- Degrees & alumni ---------------- */
export async function issueCertificate(enrolmentId: string, kind: "provisional" | "degree", opts?: { replaces?: string; reason?: string }): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  // One valid certificate per kind (unique index in migration 0021); corrections go through Reissue.
  const { data: existing } = await admin.from("certificates").select("id").eq("enrolment_id", enrolmentId).eq("type", kind).eq("valid", true).maybeSingle();
  if (existing && existing.id !== opts?.replaces) return fail(`A valid ${kind} certificate already exists. Use Reissue to correct it.`);
  const { data: e } = await admin.from("enrolments").select("id, enrolment_id, student_id, status, cgpa, batches(intake_label), programs(name)").eq("id", enrolmentId).maybeSingle();
  if (!e) return fail("Enrolment not found");
  const { data: elig } = await admin.rpc("check_degree_eligibility", { p_enrolment_id: enrolmentId });
  const eligible = !!(elig as { eligible?: boolean } | null)?.eligible;
  if (kind === "degree" && !eligible) return fail("Student is not degree-eligible yet (see eligibility checks)");
  if (kind === "provisional" && !["DEGREE_ELIGIBLE", "GRADUATED", "ALUMNI"].includes(e.status)) return fail("Provisional certificate requires DEGREE_ELIGIBLE status");
  const token = randomHex(16);
  const verifyUrl = `${appUrl()}/verify/${token}`;
  const { data: prof } = await admin.from("profiles").select("full_name").eq("id", e.student_id).single();
  const bytes = await certificatePdf({ type: kind, studentName: prof?.full_name ?? "Student", enrolmentId: e.enrolment_id, program: (e.programs as unknown as { name: string }).name, batch: (e.batches as unknown as { intake_label: string }).intake_label, cgpa: Number(e.cgpa ?? 0), verifyUrl, issuedAt: new Date().toISOString(), qrToken: token });
  // The token is in the file name so a reissue never overwrites the earlier PDF (kept for the audit trail).
  const path = await uploadPdf(admin, "certificates", `${e.id}/${kind}-${token}.pdf`, bytes);
  if (opts?.replaces) {
    const { error: revErr } = await admin.from("certificates").update({ valid: false, revoked_at: new Date().toISOString(), revoked_reason: `Reissued: ${opts.reason ?? ""}` }).eq("id", opts.replaces).eq("valid", true);
    if (revErr) return fail(revErr.message);
  }
  // Issued "pending approval": the learner sees, downloads and is emailed about it only after a second person approves.
  const { data: created, error } = await admin.from("certificates").insert({ enrolment_id: e.id, type: kind, pdf_ref: path, qr_token: token, sha256: sha256(bytes), issued_by: user.id, verification_url: verifyUrl, status: "pending_approval", meta: { cgpa: e.cgpa, replaces: opts?.replaces ?? null, reason: opts?.reason ?? null } as Json }).select("id").single();
  if (error) return fail(error.code === "23505" ? `A valid ${kind} certificate was issued a moment ago.` : error.message);
  if (opts?.replaces) await admin.from("certificates").update({ replaced_by: created.id }).eq("id", opts.replaces);
  const { data: approvers } = await admin.from("profiles").select("id").contains("roles", ["super_admin"]).eq("is_active", true).neq("id", user.id);
  const { data: issuer } = await admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  await notifyUsers(admin, (approvers ?? []).map((a) => a.id), "certificate_pending_approval", { type: kind, student: prof?.full_name ?? "", enrolment_id: e.enrolment_id, issuer: issuer?.full_name ?? "an administrator" }, { link: "/admin/results/degrees?status=GRADUATED" });
  await audit(opts?.replaces ? "admin.certificate.reissue" : "admin.certificate.issue", "certificate", created.id, { kind, token, replaces: opts?.replaces, reason: opts?.reason, status: "pending_approval" });
  revalidatePath("/admin/results/degrees");
  return ok(`${kind === "degree" ? "Degree" : "Provisional"} certificate ${opts?.replaces ? "reissued" : "generated"} and sent for approval. The learner is notified once it is approved.`);
}

/**
 * Approve a pending degree / provisional certificate (maker-checker): the super admin (Registrar / Controller of
 * Examinations), or an admin other than the one who issued it. Releases it to the learner, emails them, and marks
 * the learner GRADUATED for a degree certificate.
 */
export async function approveCertificate(certificateId: string): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  if (!uuid.safeParse(certificateId).success) return fail("Invalid certificate");
  const { data: c } = await admin.from("certificates").select("id, type, status, valid, issued_by, enrolment_id, verification_url").eq("id", certificateId).maybeSingle();
  if (!c || !c.valid) return fail("Certificate not found or revoked");
  if (c.status === "approved") return fail("Already approved");
  const superAdmin = user.roles.includes("super_admin");
  if (!superAdmin && c.issued_by === user.id) return fail("A different person must approve a certificate you issued (super admin or another admin).");
  const { data: upd, error } = await admin.from("certificates").update({ status: "approved", approved_at: new Date().toISOString(), approved_by: user.id }).eq("id", c.id).eq("status", "pending_approval").select("id").maybeSingle();
  if (error) return fail(error.message);
  if (!upd) return fail("Already approved");
  const { data: e } = await admin.from("enrolments").select("id, status, student_id").eq("id", c.enrolment_id).single();
  if (c.type === "degree" && e?.status === "DEGREE_ELIGIBLE") await admin.rpc("transition_enrolment", { p_enrolment_id: e.id, p_to: "GRADUATED", p_reason: "Degree certificate approved and issued", p_actor: user.id });
  if (e) await notifyUsers(admin, [e.student_id], "certificate_issued", { type: c.type, url: c.verification_url ?? "" }, { link: "/student/certificates" });
  await audit("admin.certificate.approve", "certificate", c.id, { type: c.type, issued_by: c.issued_by });
  revalidatePath("/admin/results/degrees");
  return ok(`${c.type === "degree" ? "Degree" : "Provisional"} certificate approved. The learner has been emailed and can download it now.`);
}

const reasonSchema = z.object({ reason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(300) });

/** Revoke (e.g. malpractice finding): the QR then verifies as revoked, without personal details. */
export async function revokeCertificate(certificateId: string, fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const p = reasonSchema.safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Reason required");
  const { data: c, error } = await admin.from("certificates").update({ valid: false, revoked_at: new Date().toISOString(), revoked_reason: p.data.reason }).eq("id", certificateId).eq("valid", true).select("id, type, enrolment_id").maybeSingle();
  if (error) return fail(error.message);
  if (!c) return fail("Certificate not found or already revoked");
  await audit("admin.certificate.revoke", "certificate", c.id, { type: c.type, enrolment_id: c.enrolment_id, reason: p.data.reason });
  revalidatePath("/admin/results/degrees");
  return ok(`${c.type} certificate revoked`);
}

/** Reissue (e.g. name correction): new PDF and QR from current data; the old one is revoked and points to it. */
export async function reissueCertificate(certificateId: string, fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const p = reasonSchema.safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Reason required");
  const { data: c } = await admin.from("certificates").select("id, type, enrolment_id, valid").eq("id", certificateId).maybeSingle();
  if (!c || !c.valid) return fail("Only a valid certificate can be reissued");
  return issueCertificate(c.enrolment_id, c.type as "provisional" | "degree", { replaces: c.id, reason: p.data.reason });
}

export async function moveToAlumni(enrolmentId: string): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const { data: e } = await admin.from("enrolments").select("id, status, student_id").eq("id", enrolmentId).maybeSingle();
  if (!e) return fail("Enrolment not found");
  if (e.status !== "GRADUATED") return fail("Only GRADUATED students can move to Alumni");
  const { error } = await admin.rpc("transition_enrolment", { p_enrolment_id: e.id, p_to: "ALUMNI", p_reason: "Moved to alumni (read-only access)", p_actor: user.id });
  if (error) return fail(error.message);
  await notifyUsers(admin, [e.student_id], "alumni", {}, { titleOverride: "Welcome to the SSU Alumni network", bodyOverride: "Your account now has read-only access to your content, results and certificates.", channels: ["dashboard", "email"] });
  await audit("admin.enrolment.alumni", "enrolment", e.id);
  revalidatePath("/admin/results/degrees");
  return ok("Moved to Alumni");
}

export async function markDegreeEligible(enrolmentId: string): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const { data: elig } = await admin.rpc("check_degree_eligibility", { p_enrolment_id: enrolmentId });
  if (!(elig as { eligible?: boolean } | null)?.eligible) return fail("Eligibility checks not met");
  const { error } = await admin.rpc("transition_enrolment", { p_enrolment_id: enrolmentId, p_to: "DEGREE_ELIGIBLE", p_reason: "Eligibility verified by admin", p_actor: user.id });
  if (error) return fail(error.message);
  await audit("admin.enrolment.degree_eligible", "enrolment", enrolmentId);
  revalidatePath("/admin/results/degrees");
  return ok("Marked DEGREE_ELIGIBLE");
}

const backlogSchema = z.object({ bs: uuid, name: z.string().min(2), registration_open: z.string().min(10), registration_close: z.string().min(10) });
export async function createBacklogWindow(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const parsed = backlogSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const d = parsed.data;
  const info = await bsInfo(admin, d.bs);
  if (!info) return fail("Batch-semester not found");
  const { data, error } = await admin.from("exam_schedules").insert({ batch_semester_id: d.bs, name: d.name, type: "backlog", registration_open: istLocalToIso(d.registration_open), registration_close: istLocalToIso(d.registration_close) }).select("id").single();
  if (error) return fail(error.message);
  const { data: backlog } = await admin.from("enrolments").select("student_id").eq("batch_id", info.batch_id).eq("status", "BACKLOG");
  const r = await notifyUsers(admin, (backlog ?? []).map((b) => b.student_id), "backlog_window", { name: d.name }, { titleOverride: `Backlog exam registration open – ${d.name}`, bodyOverride: `Registration for ${d.name} is open until ${fmtDateTime(istLocalToIso(d.registration_close))} IST. Register from your Exams page.`, link: "/student/exams", channels: ["dashboard", "email", "sms"] });
  await audit("admin.exam_schedule.backlog_window", "exam_schedule", data.id, { notified: r.inserted });
  revalidatePath("/admin/results");
  return ok(`Backlog window created; ${r.inserted} backlog students notified`, { id: data.id });
}
