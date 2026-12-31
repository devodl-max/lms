import { NextResponse } from "next/server";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { loadAttemptById } from "@/lib/exam/attempt-server";
import { canStillWrite } from "@/lib/exam/time";

export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain", "application/zip"]);

/**
 * POST multipart/form-data: attemptId, kind = "answer" | "id", questionId (for answers), file.
 * Stores into the private `exam-media` bucket under `<attemptId>/…` and returns the storage path.
 */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }
  const attemptId = String(form.get("attemptId") ?? "");
  const kind = String(form.get("kind") ?? "answer");
  const questionId = String(form.get("questionId") ?? "");
  const file = form.get("file");
  if (!/^[0-9a-f-]{36}$/i.test(attemptId) || !(file instanceof File)) return NextResponse.json({ error: "Missing attempt or file" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "File larger than 10 MB" }, { status: 413 });
  const type = file.type || "application/octet-stream";
  if (kind === "id" && !type.startsWith("image/")) return NextResponse.json({ error: "ID document must be an image" }, { status: 415 });
  if (kind === "answer" && !ALLOWED.has(type)) return NextResponse.json({ error: `File type ${type} not allowed` }, { status: 415 });

  const full = await loadAttemptById(attemptId);
  if (!full || full.student_id !== user.id || !full.exams) return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  if (kind === "answer") {
    if (full.status !== "in_progress") return NextResponse.json({ error: `Attempt is ${full.status}` }, { status: 409 });
    if (!canStillWrite(full.exams, full.started_at)) return NextResponse.json({ error: "Time is over" }, { status: 409 });
    if (!/^[0-9a-f-]{36}$/i.test(questionId)) return NextResponse.json({ error: "Missing question" }, { status: 400 });
  } else if (!["not_started", "in_progress"].includes(full.status)) {
    return NextResponse.json({ error: "Attempt is closed" }, { status: 409 });
  }

  const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80) || "file";
  const path = kind === "id" ? `${attemptId}/identity-id.${(type.split("/")[1] ?? "jpg").replace("jpeg", "jpg")}` : `${attemptId}/q-${questionId}-${Date.now().toString(36)}-${safeName}`;
  const admin = createAdminClient();
  const bytes = Buffer.from(await file.arrayBuffer());
  const { error } = await admin.storage.from("exam-media").upload(path, bytes, { contentType: type, upsert: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // A government ID can be uploaded after the face check (when the face did not match): record it on the attempt.
  if (kind === "id") {
    const identity = (full.identity_check && typeof full.identity_check === "object" ? full.identity_check : {}) as Record<string, unknown>;
    await admin.from("exam_attempts").update({ identity_check: { ...identity, id_ref: `exam-media/${path}`, id_uploaded_at: new Date().toISOString() } as never }).eq("id", attemptId);
  }
  await logActivity(kind === "id" ? "exam.identity_upload" : "exam.upload", "exam_attempt", attemptId, { path, size: file.size, type, question_id: questionId || undefined });
  return NextResponse.json({ path, name: file.name, size: file.size, type });
}
