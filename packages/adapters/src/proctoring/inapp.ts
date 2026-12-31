import { createHash, randomBytes } from "node:crypto";
import type {
  CreateSessionInput,
  CreateSessionResult,
  EndSessionResult,
  ProctoringAdapter,
  ProctoringEvent,
  ProctoringFlag,
  VerifyIdentityInput,
  VerifyIdentityResult,
} from "./types";

/**
 * SSU's own proctoring. Detection (faces, gaze, phones, voices, screen share) runs in the candidate's browser; the
 * app stores every flag and its evidence in exam_attempts / proctoring_sessions and the exam-media bucket. This
 * adapter therefore keeps no state of its own: sessions are derived from the attempt id, flags come back from the DB.
 */
const ref = (attemptId: string) => `inapp_${createHash("sha256").update(attemptId).digest("hex").slice(0, 24)}`;

export const inappProctoring: ProctoringAdapter = {
  name: "inapp",
  async createSession(input: CreateSessionInput): Promise<CreateSessionResult> {
    return { sessionRef: ref(input.examAttemptId), token: randomBytes(16).toString("hex") };
  },
  async verifyIdentity(input: VerifyIdentityInput): Promise<VerifyIdentityResult> {
    const m = input.clientMatch;
    const score = m && m.referenceFound && Number.isFinite(m.score) ? Math.max(0, Math.min(1, m.score)) : 0;
    const oneFace = (m?.facesInPhoto ?? 0) === 1;
    return { faceMatchScore: score, passed: !!m?.referenceFound && oneFace && score >= 0.7, livenessPassed: oneFace };
  },
  async recordEvent(event: ProctoringEvent): Promise<ProctoringFlag> {
    return { id: `f_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`, type: event.type, severity: event.severity, at: event.at ?? new Date().toISOString(), meta: event.meta };
  },
  async getFlags(): Promise<ProctoringFlag[]> {
    return []; // flags are read from exam_attempts.flags by the app
  },
  async endSession(): Promise<EndSessionResult> {
    return { summary: { totalFlags: 0, bySeverity: { low: 0, medium: 0, high: 0 }, byType: {}, riskScore: 0, recommendation: "clear" } };
  },
  async simulateFlags(): Promise<ProctoringFlag[]> {
    throw new Error("simulateFlags is only available on the mock proctoring adapter");
  },
};
