import "server-only";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getBranding } from "@/lib/branding";
import type { CMData } from "./content-manager";

type SubjectInfo = { id: string; code: string; name: string; semester_id: string; program: { code: string } | null };

/**
 * Everything the content manager needs for one subject. Shared by the faculty route (/faculty/subjects/[id]) and the
 * OL Cell route (/admin/programs/[programId]/subjects/[id]); callers decide who may open it.
 */
export async function loadContentManager(subject: SubjectInfo, batchId: string | null, studentIds: string[]): Promise<CMData> {
  const supabase = await createClient();
  const admin = createAdminClient();
  const [{ data: modules }, { data: questions }, { data: bss }] = await Promise.all([
    supabase.from("modules").select("id, title, description, order, chapters(id, title, order, prerequisite_chapter_id, unlock_rule, estimated_hours, content_items(id, type, title, order, primary_url, backup_url, file_ref, version, is_downloadable, published_at, duration_seconds, transcript, video_index, deleted_at, updated_at))").eq("subject_id", subject.id).order("order"),
    supabase.from("question_bank").select("id, type, chapter_id, difficulty, body").eq("subject_id", subject.id).is("deleted_at", null).eq("exam_only", false).order("created_at", { ascending: false }).limit(500),
    admin.from("batch_semesters").select("id, start_date, batch:batches(intake_label, status)").eq("semester_id", subject.semester_id).order("start_date", { ascending: false }),
  ]);
  const chapterIds = (modules ?? []).flatMap((m) => m.chapters.map((c) => c.id));
  const [{ data: checkpoints }, { data: students }, { data: live }] = await Promise.all([
    chapterIds.length ? supabase.from("quizzes").select("id, title, video_timestamp, content_item_id, question_ids, chapter_id, pass_percent").eq("is_embedded_in_video", true).in("chapter_id", chapterIds) : Promise.resolve({ data: [] as never[] }),
    studentIds.length ? supabase.from("profiles").select("id, full_name, email").in("id", studentIds.slice(0, 1000)).order("full_name") : Promise.resolve({ data: [] as { id: string; full_name: string; email: string | null }[] }),
    chapterIds.length ? admin.from("sessions").select("id, chapter_id, title, starts_at, ends_at, join_url, status, batch_semester_id").in("chapter_id", chapterIds).order("starts_at") : Promise.resolve({ data: [] as never[] }),
  ]);
  const bsLabel = new Map((bss ?? []).map((b) => [b.id, `${subject.program?.code ?? ""} ${b.batch?.intake_label ?? ""}`.trim()]));

  const { limits } = await getBranding();
  return {
    downloadDefault: limits.downloadDefault,
    subject: { id: subject.id, code: subject.code, name: subject.name, program: subject.program?.code ?? "" },
    batchId,
    modules: (modules ?? []).sort((a, b) => a.order - b.order).map((m) => ({
      id: m.id, title: m.title, description: m.description, order: m.order,
      chapters: m.chapters.sort((a, b) => a.order - b.order).map((c) => ({
        id: c.id, title: c.title, order: c.order, prerequisite_chapter_id: c.prerequisite_chapter_id, unlock_rule: (c.unlock_rule as { type?: string })?.type ?? "prev_quiz_passed", estimated_hours: Number(c.estimated_hours ?? 0),
        items: c.content_items.filter((i) => !i.deleted_at).sort((a, b) => a.order - b.order).map((i) => ({ ...i, video_index: (i.video_index as { t: number; label: string }[] | null) ?? [] })),
        checkpoints: (checkpoints ?? []).filter((q) => q.chapter_id === c.id).map((q) => ({ id: q.id, title: q.title, video_timestamp: q.video_timestamp ?? 0, content_item_id: q.content_item_id, question_ids: q.question_ids ?? [], pass_percent: Number(q.pass_percent) })),
      })),
    })),
    questions: (questions ?? []).map((q) => ({ id: q.id, type: q.type, chapter_id: q.chapter_id, difficulty: q.difficulty, text: ((q.body as { text?: string })?.text ?? "").slice(0, 100) })),
    students: students ?? [],
    liveClasses: (live ?? []).filter((l): l is typeof l & { chapter_id: string } => !!l.chapter_id).map((l) => ({ id: l.id, chapter_id: l.chapter_id, title: l.title, starts_at: l.starts_at, ends_at: l.ends_at, join_url: l.join_url, status: l.status, batch: bsLabel.get(l.batch_semester_id) ?? "" })),
    batchSemesters: (bss ?? []).filter((b) => b.batch?.status !== "completed").map((b) => ({ id: b.id, label: bsLabel.get(b.id) ?? b.id })),
  };
}
