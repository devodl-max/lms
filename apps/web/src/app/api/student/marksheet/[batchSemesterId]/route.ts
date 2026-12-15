import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { loadPdf, simplePdf } from "@/app/student/_lib/data";

export const dynamic = "force-dynamic";

/** Semester marksheet PDF for the signed-in student (RLS: only own published results). Streams bytes; nothing is uploaded. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/student/marksheet/[batchSemesterId]">) {
  const { batchSemesterId } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { data: enrolment } = await supabase.from("enrolments").select("id, enrolment_id, program_id, batch_id, cgpa, student_id").eq("student_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!enrolment) return NextResponse.json({ error: "no enrolment" }, { status: 404 });
  const [{ data: results }, { data: sr }, { data: bs }, { data: profile }, { data: program }, { data: batch }] = await Promise.all([
    supabase.from("results").select("*").eq("enrolment_id", enrolment.id).eq("batch_semester_id", batchSemesterId).eq("published", true),
    supabase.from("semester_results").select("*").eq("enrolment_id", enrolment.id).eq("batch_semester_id", batchSemesterId).maybeSingle(),
    supabase.from("batch_semesters").select("id, semester_id, results_published_at").eq("id", batchSemesterId).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("programs").select("name, code").eq("id", enrolment.program_id).maybeSingle(),
    supabase.from("batches").select("intake_label").eq("id", enrolment.batch_id).maybeSingle(),
  ]);
  if (!bs || (!results?.length && !sr)) return NextResponse.json({ error: "results not published" }, { status: 404 });
  const { data: sem } = await supabase.from("semesters").select("number").eq("id", bs.semester_id).maybeSingle();
  const subjectIds = (results ?? []).map((r) => r.subject_id);
  const { data: subjects } = subjectIds.length ? await supabase.from("subjects").select("id, code, name, credits").in("id", subjectIds) : { data: [] as { id: string; code: string; name: string; credits: number }[] };
  const subj = new Map((subjects ?? []).map((s) => [s.id, s] as const));
  const rows = (results ?? []).map((r) => ({ code: subj.get(r.subject_id)?.code ?? "", subject: subj.get(r.subject_id)?.name ?? r.subject_id, credits: subj.get(r.subject_id)?.credits ?? 0, internal: Number(r.internal_marks ?? 0), external: Number(r.external_marks ?? 0), total: Number(r.total ?? 0), grade: r.grade ?? "-", points: Number(r.grade_points ?? 0) })).sort((a, b) => a.code.localeCompare(b.code));
  const semester = sem?.number ?? "";
  const studentName = profile?.full_name ?? "Student";
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const qrToken = `ms-${enrolment.enrolment_id}-${semester}`;

  let bytes: Uint8Array | null = null;
  try {
    const pdf = await loadPdf();
    if (pdf?.marksheet) {
      bytes = await pdf.marksheet({ studentName, enrolmentId: enrolment.enrolment_id, program: `${program?.name ?? ""} (${program?.code ?? ""})`, batch: batch?.intake_label ?? "", semester, rows, sgpa: Number(sr?.sgpa ?? 0), cgpa: enrolment.cgpa ?? undefined, result: sr?.outcome === "promoted" ? "PASS" : sr?.outcome === "backlog" ? `BACKLOG (${sr.backlogs})` : "PUBLISHED", issuedAt: sr?.published_at ?? bs.results_published_at ?? new Date().toISOString(), qrToken, verifyUrl: `${base}/verify/${qrToken}` });
    }
  } catch {
    bytes = null;
  }
  if (!bytes) {
    bytes = await simplePdf(`Grade card - Semester ${semester}`, [
      `Student: ${studentName}   Enrolment ID: ${enrolment.enrolment_id}`,
      `Programme: ${program?.name ?? ""} (${program?.code ?? ""})   Batch: ${batch?.intake_label ?? ""}`,
      "",
      "Code      Subject                                   Cr   Int   Ext   Total  Grade",
      ...rows.map((r) => `${r.code.padEnd(9)} ${r.subject.slice(0, 40).padEnd(41)} ${String(r.credits).padStart(2)}  ${String(r.internal).padStart(5)} ${String(r.external).padStart(5)} ${String(r.total).padStart(6)}  ${r.grade}`),
      "",
      `SGPA: ${sr?.sgpa ?? "-"}    Credits earned: ${sr?.credits_earned ?? "-"}    Backlogs: ${sr?.backlogs ?? 0}    Outcome: ${sr?.outcome ?? "-"}`,
      `CGPA to date: ${enrolment.cgpa ?? "-"}`,
    ]);
  }
  await logActivity("result.marksheet_downloaded", "batch_semester", batchSemesterId);
  return new NextResponse(Buffer.from(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="marksheet-sem${semester}-${enrolment.enrolment_id.replace(/\//g, "-")}.pdf"`, "cache-control": "private, no-store" } });
}
