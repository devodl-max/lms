import { ApiError, apiHandler, apiJson, paged, pagination, readJson, requireApiKey, UUID_RE } from "@/lib/api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET /api/v1/results?batch_semester_id=<uuid>[&enrolment_id=SSU/OL/...][&published=true][&page&limit]  (scope exam:read)
 * Subject-wise results plus the semester summary (SGPA / outcome) for a batch-semester.
 */
export const GET = apiHandler(async (request) => {
  const { admin } = await requireApiKey(request, "exam:read");
  const url = new URL(request.url);
  const bsId = url.searchParams.get("batch_semester_id");
  if (!bsId || !UUID_RE.test(bsId)) throw new ApiError(400, "batch_semester_id (uuid) is required", "bad_request");
  const p = pagination(url, { limit: 100, max: 1000 });
  let q = admin
    .from("results")
    .select("id, internal_marks, external_marks, total, grade, grade_points, status, published, updated_at, enrolment:enrolments!inner(id, enrolment_id, student:profiles!student_id(full_name)), subject:subjects(code, name, credits)", { count: "exact" })
    .eq("batch_semester_id", bsId);
  const enrolmentId = url.searchParams.get("enrolment_id");
  if (enrolmentId) q = UUID_RE.test(enrolmentId) ? q.eq("enrolment_id", enrolmentId) : q.eq("enrolment.enrolment_id", decodeURIComponent(enrolmentId));
  const published = url.searchParams.get("published");
  if (published === "true" || published === "false") q = q.eq("published", published === "true");
  const { data, error, count } = await q.order("enrolment_id").range(p.from, p.to);
  if (error) throw new Error(error.message);
  const { data: semester } = await admin
    .from("semester_results")
    .select("enrolment:enrolments!inner(enrolment_id), sgpa, credits_earned, backlogs, outcome, published_at")
    .eq("batch_semester_id", bsId)
    .limit(1000);
  const { data: bs } = await admin.from("batch_semesters").select("id, start_date, end_date, results_published_at, batch:batches(intake_label, program:programs(code, name)), semester:semesters(number)").eq("id", bsId).maybeSingle();
  return apiJson({ batch_semester: bs, ...paged(data ?? [], count, p), semester_results: semester ?? [] });
});

interface MarkRow {
  enrolment_id: string;
  subject_code?: string;
  subject_id?: string;
  external_marks: number;
  evaluator_ref?: string;
}

/**
 * POST /api/v1/results  (scope exam:write)
 * Body: { batch_semester_id, marks: [{ enrolment_id, subject_code|subject_id, external_marks, evaluator_ref? }], process?: boolean }
 * External (term-end) marks from the exam cell. When the student has an exam attempt, the mark is written as a moderated
 * evaluation (so `process_results` picks it up); otherwise it is upserted straight into `results.external_marks`.
 * `process: true` re-runs `process_results` (unpublished) afterwards.
 */
export const POST = apiHandler(async (request) => {
  const { admin, name: keyName } = await requireApiKey(request, "exam:write");
  const body = await readJson<{ batch_semester_id?: string; marks?: MarkRow[]; process?: boolean }>(request);
  const bsId = body.batch_semester_id ?? "";
  if (!UUID_RE.test(bsId)) throw new ApiError(400, "batch_semester_id (uuid) is required", "bad_request");
  if (!Array.isArray(body.marks) || body.marks.length === 0) throw new ApiError(400, "marks[] is required", "bad_request");
  if (body.marks.length > 2000) throw new ApiError(413, "Max 2000 marks per request", "too_large");

  const { data: bs } = await admin.from("batch_semesters").select("id, batch_id, semester_id, batch:batches(program_id)").eq("id", bsId).maybeSingle();
  if (!bs) throw new ApiError(404, "batch_semester not found", "not_found");
  const programId = (bs.batch as { program_id: string } | null)?.program_id ?? "";
  const { data: subjects } = await admin.from("subjects").select("id, code").eq("program_id", programId).eq("semester_id", bs.semester_id);
  const { data: exams } = await admin.from("exams").select("id, subject_id, exam_schedule:exam_schedules!inner(batch_semester_id)").eq("exam_schedule.batch_semester_id", bsId);

  const results: Array<{ index: number; ok: boolean; mode?: "evaluation" | "results"; error?: string }> = [];
  for (let i = 0; i < body.marks.length; i++) {
    const m = body.marks[i];
    try {
      const marks = Number(m.external_marks);
      if (!Number.isFinite(marks) || marks < 0) throw new Error("external_marks must be a non-negative number");
      const subject = (subjects ?? []).find((s) => s.id === m.subject_id || (m.subject_code && s.code.toUpperCase() === m.subject_code.toUpperCase()));
      if (!subject) throw new Error(`unknown subject ${m.subject_code ?? m.subject_id}`);
      let eq = admin.from("enrolments").select("id, student_id").eq("batch_id", bs.batch_id);
      eq = UUID_RE.test(m.enrolment_id) ? eq.eq("id", m.enrolment_id) : eq.eq("enrolment_id", m.enrolment_id);
      const { data: enr } = await eq.maybeSingle();
      if (!enr) throw new Error(`unknown enrolment ${m.enrolment_id} in this batch`);

      const examIds = (exams ?? []).filter((e) => e.subject_id === subject.id).map((e) => e.id);
      let attemptId: string | null = null;
      if (examIds.length) {
        const { data: att } = await admin.from("exam_attempts").select("id").in("exam_id", examIds).eq("student_id", enr.student_id).order("submitted_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
        attemptId = att?.id ?? null;
      }
      if (attemptId) {
        const { data: ev } = await admin.from("evaluations").select("id").eq("exam_attempt_id", attemptId).order("created_at", { ascending: false }).limit(1).maybeSingle();
        const patch = { total: marks, moderated_total: marks, status: "moderated", marks: { external: marks, source: "api", evaluator_ref: m.evaluator_ref ?? keyName } };
        const { error } = ev ? await admin.from("evaluations").update(patch).eq("id", ev.id) : await admin.from("evaluations").insert({ exam_attempt_id: attemptId, ...patch });
        if (error) throw new Error(error.message);
        results.push({ index: i, ok: true, mode: "evaluation" });
      } else {
        const { data: internal } = await admin.rpc("compute_internal_marks", { p_enrolment_id: enr.id, p_subject_id: subject.id });
        const intr = Number(internal ?? 0);
        const total = Math.round((intr + marks) * 100) / 100;
        const { data: grade } = await admin.rpc("grade_for", { p_program_id: programId, p_percent: total });
        const g = (grade as Array<{ grade: string; points: number }> | null)?.[0];
        const { data: prog } = await admin.from("programs").select("pass_percent").eq("id", programId).single();
        const { error } = await admin.from("results").upsert(
          {
            enrolment_id: enr.id,
            batch_semester_id: bsId,
            subject_id: subject.id,
            internal_marks: intr,
            external_marks: marks,
            total,
            grade: g?.grade ?? null,
            grade_points: g?.points ?? null,
            status: total >= Number(prog?.pass_percent ?? 40) ? "pass" : "fail",
          },
          { onConflict: "enrolment_id,batch_semester_id,subject_id" },
        );
        if (error) throw new Error(error.message);
        results.push({ index: i, ok: true, mode: "results" });
      }
    } catch (e) {
      results.push({ index: i, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  let processed: number | null = null;
  if (body.process) {
    const { data, error } = await admin.rpc("process_results", { p_batch_semester_id: bsId, p_publish: false });
    if (error) throw new Error(error.message);
    processed = data;
  }
  const summary = { total: body.marks.length, ok: results.filter((r) => r.ok).length, errors: results.filter((r) => !r.ok).length, processed };
  await admin.from("activity_logs").insert({ role: "system", action: "exam.external_marks_imported", entity_type: "batch_semester", entity_id: bsId, meta: { ...summary, by: keyName } });
  return apiJson({ summary, results }, { status: summary.errors === body.marks.length ? 422 : 200 });
});
