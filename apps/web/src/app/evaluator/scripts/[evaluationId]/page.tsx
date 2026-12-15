import { notFound, redirect } from "next/navigation";
import { FileText } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { gradeQuestion } from "@/lib/exam/grading";
import { asRecord, attemptCode, isObjective, optionLabel, optionValue, parseFlags, type AnswerMap, type AnswerValue, type FileAnswer, type QuestionOption, type MatchPair } from "@/lib/exam/types";
import { PageHeader } from "@/components/ui/blocks";
import { MarksForm, type ScriptQuestion } from "./marks-form";

export const dynamic = "force-dynamic";

export default async function ScriptPage({ params }: { params: Promise<{ evaluationId: string }> }) {
  const { evaluationId } = await params;
  const user = await requireRole("evaluator");
  const admin = createAdminClient();
  const { data: ev } = await admin
    .from("evaluations")
    .select("id, evaluator_id, status, marks, total, moderated_total, created_at, updated_at, exam_attempts(id, paper_id, answers, auto_score, flags, submitted_at, started_at, exams(starts_at, max_marks, subjects(code, name), exam_schedules(name)))")
    .eq("id", evaluationId)
    .maybeSingle();
  if (!ev) notFound();
  if (ev.evaluator_id !== user.id && !user.roles.includes("super_admin")) redirect("/evaluator/scripts");
  const attempt = ev.exam_attempts as unknown as { id: string; paper_id: string | null; answers: AnswerMap; auto_score: number | null; flags: unknown; submitted_at: string | null; started_at: string | null; exams: { starts_at: string; max_marks: number | null; subjects: { code: string; name: string } | null; exam_schedules: { name: string } | null } | null } | null;
  if (!attempt) notFound();

  const { data: paper } = attempt.paper_id ? await admin.from("papers").select("title, question_ids, total_marks").eq("id", attempt.paper_id).maybeSingle() : { data: null };
  const ids = paper?.question_ids ?? [];
  const { data: rows } = ids.length ? await admin.from("question_bank").select("id, type, marks, difficulty, body, answer").in("id", ids) : { data: [] as never[] };
  const byId = new Map((rows ?? []).map((r) => [r.id, r]));
  const answers = (attempt.answers ?? {}) as AnswerMap;

  const questions: ScriptQuestion[] = [];
  for (const id of ids) {
    const r = byId.get(id);
    if (!r) continue;
    const body = asRecord(r.body);
    const ans = asRecord(r.answer);
    const given = answers[id] as AnswerValue | undefined;
    const objective = isObjective(r.type);
    const options = (Array.isArray(body.options) ? body.options : r.type === "true_false" ? ["True", "False"] : []) as QuestionOption[];
    let givenLabel: string | null = null;
    let fileUrl: string | null = null;
    let matchRows: { left: string; given: string; correct: string }[] | undefined;
    if (r.type === "mcq" || r.type === "true_false") {
      const g = typeof given === "boolean" ? String(given) : typeof given === "string" ? given : null;
      const opt = options.find((o) => optionValue(o) === g || optionLabel(o).toLowerCase() === String(g).toLowerCase());
      givenLabel = g === null ? null : opt ? optionLabel(opt) : g;
    } else if (r.type === "match") {
      const pairsRaw = ans.pairs ?? body.pairs;
      const key: Record<string, string> = Array.isArray(pairsRaw) ? Object.fromEntries((pairsRaw as MatchPair[]).map((p) => [p.left, p.right])) : ((pairsRaw as Record<string, string> | undefined) ?? {});
      const g = (given && typeof given === "object" && !("path" in given) ? given : {}) as Record<string, string>;
      matchRows = Object.keys(key).map((left) => ({ left, given: g[left] ?? "", correct: key[left] ?? "" }));
    } else if (r.type === "file_upload" && given && typeof given === "object" && "path" in given) {
      const f = given as FileAnswer;
      const { data: s } = await admin.storage.from("exam-media").createSignedUrl(f.path.replace(/^exam-media\//, ""), 3600);
      fileUrl = s?.signedUrl ?? null;
      givenLabel = `${f.name} (${Math.round(f.size / 1024)} KB)`;
    } else if (typeof given === "string") {
      givenLabel = given;
    }
    const correctRaw = ans.correct ?? ans.value;
    const correctList = Array.isArray(correctRaw) ? correctRaw : correctRaw === undefined ? [] : [correctRaw];
    const correctLabel = objective && r.type !== "match"
      ? correctList.map((c) => {
          const idx = typeof c === "number" ? c : /^[a-h]$/i.test(String(c)) && options.length ? String(c).toLowerCase().charCodeAt(0) - 97 : -1;
          const o = options.find((op) => optionValue(op) === String(c)) ?? (idx >= 0 ? options[idx] : undefined);
          return o ? optionLabel(o) : String(c);
        }).join(" / ")
      : null;
    const rubric = Array.isArray(ans.rubric) ? (ans.rubric as { criterion: string; max: number }[]).map((x) => `${x.criterion} (${x.max})`).join(" · ") : typeof ans.rubric === "string" ? ans.rubric : typeof body.rubric === "string" ? body.rubric : null;
    const keywords = !objective && r.type === "short" && correctList.length ? correctList.map(String).join(", ") : null;
    const model = typeof ans.model === "string" ? ans.model : null;
    const g = objective ? gradeQuestion(r, given) : null;
    questions.push({
      id: r.id,
      type: r.type as ScriptQuestion["type"],
      marks: Number(r.marks ?? 1),
      text: String(body.text ?? ""),
      objective,
      givenLabel,
      givenHtml: r.type === "long" && typeof given === "string" ? given : null,
      matchRows,
      fileUrl,
      correctLabel,
      autoScore: g?.score ?? null,
      rubric,
      keywords,
      model,
    });
  }

  const flags = parseFlags(attempt.flags as never).map((f) => ({ type: f.type, severity: f.severity, at: f.at ?? null, t: f.t ?? null, note: f.note ?? null }));
  const initialMarks = Object.fromEntries(Object.entries(asRecord(ev.marks)).map(([k, v]) => [k, Number(v)]).filter(([, v]) => Number.isFinite(v as number))) as Record<string, number>;
  const code = attemptCode(attempt.id);

  return (
    <div>
      <PageHeader
        title={`Script ${code}`}
        subtitle={`${attempt.exams?.subjects?.name ?? "Subject"} (${attempt.exams?.subjects?.code ?? ""}) · ${attempt.exams?.exam_schedules?.name ?? ""} · exam ${fmtDate(attempt.exams?.starts_at)} · submitted ${fmtDateTime(attempt.submitted_at)}`}
        icon={FileText}
        crumbs={[{ label: "Evaluator", href: "/evaluator" }, { label: "Scripts", href: "/evaluator/scripts" }, { label: code }]}
      />
      <MarksForm
        evaluationId={ev.id}
        status={ev.status}
        readOnly={!["assigned", "in_progress"].includes(ev.status) || (ev.evaluator_id !== user.id)}
        questions={questions}
        initialMarks={initialMarks}
        autoScore={Number(attempt.auto_score ?? 0)}
        maxMarks={Number(attempt.exams?.max_marks ?? paper?.total_marks ?? questions.reduce((s, q) => s + q.marks, 0))}
        paperTitle={paper?.title ?? null}
        flags={flags}
        startedAt={attempt.started_at}
        moderatedTotal={ev.moderated_total}
      />
    </div>
  );
}
