"use server";
import { z } from "zod";
import { requireRole, logActivity, requestMeta } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/db/types";
import { choosePaper, finalizeAttempt, loadAttemptById } from "@/lib/exam/attempt-server";
import { appendFlag, ensureProctoringSession, newFlagId } from "@/lib/exam/helpers";
import { getProctoring, proctoringVendor, toAdapterConfig, withSession } from "@/lib/exam/proctoring";
import { canStillWrite, hasStarted, isEntryOpen } from "@/lib/exam/time";
import { parseFlags, type AttemptFlag, type FlagSeverity } from "@/lib/exam/types";

type Fail = { ok: false; error: string };

async function ownAttempt(attemptId: string) {
  const user = await requireRole("student");
  const full = await loadAttemptById(attemptId);
  if (!full || full.student_id !== user.id || !full.exams) return { user, full: null, error: "Attempt not found" as const };
  return { user, full, error: null };
}

const DeviceInfo = z.object({
  ua: z.string().max(500).optional(),
  platform: z.string().max(100).optional(),
  screen: z.object({ w: z.number(), h: z.number(), dpr: z.number().optional() }).optional(),
  fullscreen: z.boolean().optional(),
  camera: z.boolean().optional(),
  mic: z.boolean().optional(),
  online: z.boolean().optional(),
  timezone: z.string().max(100).optional(),
  language: z.string().max(20).optional(),
  cores: z.number().optional(),
  fingerprint: z.string().max(64).optional(),
  mobile: z.boolean().optional(),
  screenShare: z.string().max(40).optional(),
  extendedDisplay: z.boolean().optional(),
}).passthrough();

const MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i;
const dataImage = (max: number) => z.string().regex(/^data:image\/(jpeg|png|webp);base64,/).max(max);

/** Save a data-URL image into the private exam-media bucket; returns the stored path. */
async function storeImage(path: string, dataUrl: string): Promise<string | null> {
  const bytes = Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
  if (!bytes.length) return null;
  const { error } = await createAdminClient().storage.from("exam-media").upload(path, bytes, { contentType: "image/jpeg", upsert: true });
  return error ? null : path;
}

/* ---------------- identity verification (pre-exam check 2) ---------------- */
const VerifyInput = z.object({
  attemptId: z.string().uuid(),
  photoDataUrl: z.string().regex(/^data:image\/(jpeg|png|webp);base64,/).max(900_000),
  idPath: z.string().max(300).optional(),
  clientMatch: z.object({ score: z.number().min(0).max(1), distance: z.number().nullable(), referenceFound: z.boolean(), facesInPhoto: z.number().int().min(0).max(20) }).optional(),
  referenceRef: z.string().max(400).nullable().optional(),
});

export async function verifyIdentityAction(input: z.infer<typeof VerifyInput>): Promise<{ ok: true; score: number; passed: boolean; liveness: boolean; aadhaarVerified: boolean; photoRef: string } | Fail> {
  const p = VerifyInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid photo. Please capture again." };
  const { user, full, error } = await ownAttempt(p.data.attemptId);
  if (!full) return { ok: false, error };
  if (!["not_started", "in_progress"].includes(full.status)) return { ok: false, error: "This attempt is already closed" };
  const admin = createAdminClient();

  // Store the captured photo in the private exam-media bucket.
  const b64 = p.data.photoDataUrl.split(",")[1] ?? "";
  const bytes = Buffer.from(b64, "base64");
  const photoPath = `${full.id}/identity-photo.jpg`;
  await admin.storage.from("exam-media").upload(photoPath, bytes, { contentType: "image/jpeg", upsert: true });

  const { data: profile } = await admin.from("profiles").select("aadhaar_verified").eq("id", user.id).maybeSingle();
  const sessionId = await ensureProctoringSession({ attemptId: full.id, examStartsAt: full.exams!.starts_at, vendor: (await getProctoring()).name });
  const { data: ps } = await admin.from("proctoring_sessions").select("session_ref").eq("id", sessionId).maybeSingle();
  const { result, sessionRef } = await withSession(full.id, user.id, ps?.session_ref, (pr, ref) => pr.verifyIdentity({ sessionRef: ref, photoDataUrl: p.data.photoDataUrl, idDocDataUrl: p.data.idPath ? `storage:exam-media/${p.data.idPath}` : undefined, clientMatch: p.data.clientMatch }), toAdapterConfig(full.exams!.proctoring_config, full.exams!.duration_minutes));
  if (sessionRef !== ps?.session_ref) await admin.from("proctoring_sessions").update({ session_ref: sessionRef }).eq("id", sessionId);

  const identity = {
    photo_ref: `exam-media/${photoPath}`,
    id_ref: p.data.idPath ? `exam-media/${p.data.idPath}` : (full.identity_check as { id_ref?: string } | null)?.id_ref,
    face_match_score: result.faceMatchScore,
    passed: result.passed,
    liveness_passed: result.livenessPassed,
    aadhaar_verified: !!profile?.aadhaar_verified,
    verified_at: new Date().toISOString(),
    method: proctoringVendor() === "inapp" ? "browser" : proctoringVendor() === "mock" ? "simulated" : "vendor",
    reference_ref: p.data.referenceRef ?? null,
    match_distance: p.data.clientMatch?.distance ?? null,
  };
  await admin.from("exam_attempts").update({ identity_check: identity as Json, proctoring_session_id: sessionId }).eq("id", full.id);
  await logActivity("exam.identity_verify", "exam_attempt", full.id, { score: result.faceMatchScore, passed: result.passed, aadhaar_verified: identity.aadhaar_verified });
  return { ok: true, score: result.faceMatchScore, passed: result.passed, liveness: result.livenessPassed, aadhaarVerified: identity.aadhaar_verified, photoRef: identity.photo_ref };
}

/* ---------------- start (pre-exam check 4) ---------------- */
const StartInput = z.object({ attemptId: z.string().uuid(), deviceInfo: DeviceInfo, consent: z.literal(true), identityAck: z.boolean().optional() });

export async function startAttempt(input: z.infer<typeof StartInput>): Promise<{ ok: true; resumed: boolean } | Fail> {
  const p = StartInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Please complete the checks and give consent" };
  const { user, full, error } = await ownAttempt(p.data.attemptId);
  if (!full) return { ok: false, error };
  const exam = full.exams!;
  if (["submitted", "terminated", "auto_submitted"].includes(full.status)) return { ok: false, error: "This exam has already been submitted" };
  if (!hasStarted(exam)) return { ok: false, error: "The exam has not started yet" };
  if (!isEntryOpen(exam)) return { ok: false, error: "The exam window has closed" };
  const admin = createAdminClient();
  const { ip } = await requestMeta();
  const identity = (full.identity_check ?? {}) as { passed?: boolean; verified_at?: string; id_ref?: string; review_ack_at?: string };
  if (!identity.verified_at) return { ok: false, error: "Complete identity verification first" };
  const inapp = proctoringVendor() === "inapp";
  if (inapp && (p.data.deviceInfo.mobile || MOBILE_UA.test(p.data.deviceInfo.ua ?? ""))) return { ok: false, error: "Proctored exams must be taken on a laptop or desktop computer" };
  // Face did not match (or no photo on record): the exam goes ahead only with a government ID uploaded and the
  // student's acknowledgement that the proctor's decision on their identity is final.
  if (identity.passed === false && full.status === "not_started") {
    if (inapp && !identity.id_ref) return { ok: false, error: "Upload a government photo ID to continue" };
    if (inapp && !p.data.identityAck && !identity.review_ack_at) return { ok: false, error: "Please accept that the proctor's decision on your identity is final" };
    if (p.data.identityAck && !identity.review_ack_at) await admin.from("exam_attempts").update({ identity_check: { ...identity, review_ack_at: new Date().toISOString() } as Json }).eq("id", full.id);
  }

  const sessionId = await ensureProctoringSession({ attemptId: full.id, examStartsAt: exam.starts_at, vendor: (await getProctoring()).name });
  const { data: ps } = await admin.from("proctoring_sessions").select("session_ref").eq("id", sessionId).maybeSingle();
  const { sessionRef } = await withSession(full.id, user.id, ps?.session_ref, async () => true, toAdapterConfig(exam.proctoring_config, exam.duration_minutes));
  if (sessionRef !== ps?.session_ref) await admin.from("proctoring_sessions").update({ session_ref: sessionRef }).eq("id", sessionId);

  const resumed = full.status === "in_progress" && !!full.started_at;
  const patch: Record<string, unknown> = {
    status: "in_progress",
    started_at: full.started_at ?? new Date().toISOString(),
    paper_id: full.paper_id ?? choosePaper(exam),
    ip,
    device_info: { ...p.data.deviceInfo, consent_at: new Date().toISOString(), consent_version: "proctoring-v1" },
    proctoring_session_id: sessionId,
    last_saved_at: new Date().toISOString(),
  };
  const { error: upErr } = await admin.from("exam_attempts").update(patch as never).eq("id", full.id);
  if (upErr) return { ok: false, error: upErr.message };
  if (!resumed && identity.passed === false) {
    await appendFlag(full.id, { id: newFlagId(), type: "identity_failed", severity: "high", at: new Date().toISOString(), note: identity.id_ref ? "Face did not match the photo on record; government ID uploaded; proctor review required (student accepted the proctor's decision as final)" : "Face-match below threshold at check-in; proctor review required", source: "system", meta: identity.id_ref ? { evidence: [`exam-media/${identity.id_ref}`] } : undefined }, exam.starts_at);
  }
  await logActivity(resumed ? "exam.resume" : "exam.start", "exam_attempt", full.id, { paper_id: patch.paper_id, ip, fingerprint: p.data.deviceInfo.fingerprint });
  return { ok: true, resumed };
}

/* ---------------- autosave ---------------- */
const SaveInput = z.object({
  attemptId: z.string().uuid(),
  answers: z.record(z.string(), z.unknown()),
  scratchpad: z.object({ strokes: z.array(z.unknown()).max(2000), notes: z.string().max(20_000), marked: z.array(z.string()).max(500), updatedAt: z.string().optional() }).optional(),
  seq: z.number().int().nonnegative().optional(),
});

export async function saveAnswers(input: z.infer<typeof SaveInput>): Promise<{ ok: true; savedAt: string } | Fail> {
  const p = SaveInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid save payload" };
  const { full, error } = await ownAttempt(p.data.attemptId);
  if (!full) return { ok: false, error };
  if (full.status !== "in_progress") return { ok: false, error: `Attempt is ${full.status}` };
  if (!canStillWrite(full.exams!, full.started_at)) return { ok: false, error: "Time is over" };
  const savedAt = new Date().toISOString();
  // RLS client on purpose: the DB policy only lets a student update their own in-progress attempt.
  const supabase = await createClient();
  const patch: Record<string, unknown> = { answers: p.data.answers as Json, last_saved_at: savedAt };
  if (p.data.scratchpad) patch.scratchpad_data = { ...p.data.scratchpad, updatedAt: savedAt } as Json;
  const { error: upErr } = await supabase.from("exam_attempts").update(patch as never).eq("id", full.id).eq("student_id", full.student_id);
  if (upErr) return { ok: false, error: upErr.message };
  if ((p.data.seq ?? 0) % 20 === 0) await logActivity("exam.save", "exam_attempt", full.id, { seq: p.data.seq, answered: Object.keys(p.data.answers).length });
  return { ok: true, savedAt };
}

/* ---------------- proctoring events from the browser ---------------- */
const CLIENT_EVENTS = ["tab_switch", "fullscreen_exit", "no_face", "audio_detected", "multiple_faces", "gaze_away", "phone_detected", "object_detected", "screen_share_stopped", "multiple_monitors", "ai_unavailable"] as const;
const EventInput = z.object({
  attemptId: z.string().uuid(),
  type: z.enum(CLIENT_EVENTS),
  meta: z.record(z.string(), z.unknown()).optional(),
  /** Evidence captured in the browser at the moment of the event. */
  camera: dataImage(400_000).optional(),
  screen: dataImage(900_000).optional(),
});

const CLIENT_SEVERITY: Record<(typeof CLIENT_EVENTS)[number], FlagSeverity> = {
  tab_switch: "medium", fullscreen_exit: "medium", no_face: "medium", audio_detected: "low", multiple_faces: "high", gaze_away: "low",
  phone_detected: "high", object_detected: "medium", screen_share_stopped: "high", multiple_monitors: "high", ai_unavailable: "low",
};
const CLIENT_NOTE: Partial<Record<(typeof CLIENT_EVENTS)[number], string>> = {
  fullscreen_exit: "Left full-screen mode", no_face: "No face in the camera", multiple_faces: "More than one face in the camera",
  gaze_away: "Looked away from the screen", phone_detected: "Mobile phone seen in the camera", object_detected: "Book or notes seen in the camera",
  audio_detected: "Voices or talking picked up by the microphone", screen_share_stopped: "Screen sharing was stopped",
  multiple_monitors: "A second monitor is connected", ai_unavailable: "AI monitoring could not start on this device",
};
/** Event types the vendor adapters understand; the rest are recorded by the app only. */
const ADAPTER_TYPES = new Set(["tab_switch", "multiple_faces", "no_face", "gaze_away", "audio_detected", "phone_detected", "object_detected", "screen_share_stopped", "multiple_monitors"]);

export async function recordProctoringEvent(input: z.infer<typeof EventInput>): Promise<{ ok: true; count: number; limit: number } | Fail> {
  const p = EventInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid event" };
  const { user, full, error } = await ownAttempt(p.data.attemptId);
  if (!full) return { ok: false, error };
  if (full.status !== "in_progress") return { ok: false, error: "Attempt not in progress" };
  const admin = createAdminClient();
  const { data: ps } = await admin.from("proctoring_sessions").select("id, session_ref").eq("exam_attempt_id", full.id).maybeSingle();
  const adapterType = (p.data.type === "fullscreen_exit" ? "tab_switch" : p.data.type) as Parameters<Awaited<ReturnType<typeof getProctoring>>["recordEvent"]>[0]["type"];
  const ai = !["tab_switch", "fullscreen_exit", "screen_share_stopped", "multiple_monitors"].includes(p.data.type);
  let flag: AttemptFlag = { id: newFlagId(), type: p.data.type, severity: CLIENT_SEVERITY[p.data.type], at: new Date().toISOString(), source: ai ? "ai" : "client", note: CLIENT_NOTE[p.data.type], meta: p.data.meta };
  if (ADAPTER_TYPES.has(adapterType) || p.data.type === "fullscreen_exit") {
    try {
      const { result, sessionRef } = await withSession(full.id, user.id, ps?.session_ref, (pr, ref) => pr.recordEvent({ sessionRef: ref, type: adapterType, severity: CLIENT_SEVERITY[p.data.type], meta: p.data.meta }), toAdapterConfig(full.exams!.proctoring_config, full.exams!.duration_minutes));
      flag = { ...flag, id: result.id, t: result.t, note: CLIENT_NOTE[p.data.type] ?? result.note };
      if (ps && sessionRef !== ps.session_ref) await admin.from("proctoring_sessions").update({ session_ref: sessionRef }).eq("id", ps.id);
    } catch {
      /* adapter unavailable: still persist the flag */
    }
  }
  const evidence: string[] = [];
  if (p.data.camera) { const path = await storeImage(`${full.id}/evidence/${flag.id}-camera.jpg`, p.data.camera); if (path) evidence.push(`exam-media/${path}`); }
  if (p.data.screen) { const path = await storeImage(`${full.id}/evidence/${flag.id}-screen.jpg`, p.data.screen); if (path) evidence.push(`exam-media/${path}`); }
  if (evidence.length) flag = { ...flag, meta: { ...(flag.meta ?? {}), evidence } };
  if (!flag.t && full.started_at) flag.t = Math.max(0, Math.round((Date.now() - Date.parse(full.started_at)) / 1000));
  const count = (await appendFlag(full.id, flag, full.exams!.starts_at)) ?? 0;
  const limit = Number((full.exams!.proctoring_config as { tab_switch_limit?: number } | null)?.tab_switch_limit ?? 3);
  await logActivity("exam.flag", "exam_attempt", full.id, { type: p.data.type, severity: flag.severity, count });
  return { ok: true, count, limit };
}

/* ---------------- periodic evidence (in-app proctoring, every 2 min from the room) ---------------- */
const SnapshotInput = z.object({ attemptId: z.string().uuid(), camera: dataImage(400_000).optional(), screen: dataImage(900_000).optional() });

export async function saveEvidenceSnapshot(input: z.infer<typeof SnapshotInput>): Promise<{ ok: true; saved: number } | Fail> {
  const p = SnapshotInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid snapshot" };
  const { full, error } = await ownAttempt(p.data.attemptId);
  if (!full) return { ok: false, error };
  if (full.status !== "in_progress") return { ok: false, error: "Attempt not in progress" };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let saved = 0;
  if (p.data.camera && (await storeImage(`${full.id}/evidence/periodic-${stamp}-camera.jpg`, p.data.camera))) saved++;
  if (p.data.screen && (await storeImage(`${full.id}/evidence/periodic-${stamp}-screen.jpg`, p.data.screen))) saved++;
  return { ok: true, saved };
}

/* ---------------- mock AI monitoring (every 60s from the room) ---------------- */
export async function simulateAiFlags(input: { attemptId: string }): Promise<{ ok: true; flags: AttemptFlag[]; total: number } | Fail> {
  const p = z.object({ attemptId: z.string().uuid() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid request" };
  const { user, full, error } = await ownAttempt(p.data.attemptId);
  if (!full) return { ok: false, error };
  if (full.status !== "in_progress") return { ok: false, error: "Attempt not in progress" };
  const cfg = (full.exams!.proctoring_config ?? {}) as { ai_monitoring?: boolean; eye_tracking?: boolean; audio?: boolean };
  if (cfg.ai_monitoring === false) return { ok: true, flags: [], total: parseFlags(full.flags).length };
  const admin = createAdminClient();
  const { data: ps } = await admin.from("proctoring_sessions").select("id, session_ref").eq("exam_attempt_id", full.id).maybeSingle();
  // Roughly one AI flag every other minute keeps demos lively without burying real events.
  const count = Math.random() < 0.5 ? 1 : 0;
  if (!count) return { ok: true, flags: [], total: parseFlags(full.flags).length };
  let created: AttemptFlag[] = [];
  try {
    const { result, sessionRef } = await withSession(full.id, user.id, ps?.session_ref, (pr, ref) => pr.simulateFlags(ref, count), toAdapterConfig(full.exams!.proctoring_config, full.exams!.duration_minutes));
    if (ps && sessionRef !== ps.session_ref) await admin.from("proctoring_sessions").update({ session_ref: sessionRef }).eq("id", ps.id);
    created = result
      .filter((f) => (cfg.eye_tracking === false ? f.type !== "gaze_away" : true) && (cfg.audio === false ? f.type !== "audio_detected" : true))
      .map((f) => ({ id: f.id, type: f.type, severity: f.severity, at: new Date().toISOString(), t: full.started_at ? Math.max(0, Math.round((Date.now() - Date.parse(full.started_at)) / 1000)) : f.t, note: f.note, source: "ai" as const, meta: f.meta }));
  } catch {
    created = [];
  }
  let total = parseFlags(full.flags).length;
  for (const f of created) total = (await appendFlag(full.id, f, full.exams!.starts_at)) ?? total;
  if (created.length) await logActivity("exam.flag", "exam_attempt", full.id, { source: "ai", types: created.map((f) => f.type) });
  return { ok: true, flags: created, total };
}

/* ---------------- status poll ---------------- */
export async function getAttemptStatus(input: { attemptId: string }): Promise<{ ok: true; status: string; flagCount: number; serverNow: string; lastSavedAt: string | null } | Fail> {
  const p = z.object({ attemptId: z.string().uuid() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid request" };
  const { full, error } = await ownAttempt(p.data.attemptId);
  if (!full) return { ok: false, error };
  return { ok: true, status: full.status, flagCount: parseFlags(full.flags).length, serverNow: new Date().toISOString(), lastSavedAt: full.last_saved_at };
}

/* ---------------- submit ---------------- */
const SubmitInput = SaveInput.extend({ reason: z.enum(["manual", "auto"]).default("manual") });

export async function submitAttempt(input: z.infer<typeof SubmitInput>): Promise<{ ok: true; status: string } | Fail> {
  const p = SubmitInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid submission" };
  const { full, error } = await ownAttempt(p.data.attemptId);
  if (!full) return { ok: false, error };
  if (["submitted", "terminated", "auto_submitted"].includes(full.status)) return { ok: true, status: full.status };
  if (full.status !== "in_progress") return { ok: false, error: "Attempt has not started" };
  const admin = createAdminClient();
  // The last save rides along with the submit, but only within the attempt's time (+90 s for the auto-submit
  // round trip). After that the answers saved in time are the ones graded.
  if (canStillWrite(full.exams!, full.started_at)) {
    const patch: Record<string, unknown> = { answers: p.data.answers as Json };
    if (p.data.scratchpad) patch.scratchpad_data = { ...p.data.scratchpad, updatedAt: new Date().toISOString() } as Json;
    await admin.from("exam_attempts").update(patch as never).eq("id", full.id);
  }
  const r = await finalizeAttempt(full.id, p.data.reason === "auto" ? "auto" : "manual");
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, status: "submitted" };
}
