import { createHash } from "node:crypto";
import { fnv1a } from "../env";
import { mockLog } from "../mock-log";
import type {
  CreateSessionInput,
  CreateSessionResult,
  EndSessionResult,
  FlagSeverity,
  ProctoringAdapter,
  ProctoringEvent,
  ProctoringFlag,
  ProctoringFlagType,
  SessionSummary,
  VerifyIdentityInput,
  VerifyIdentityResult,
} from "./types";

interface MockSession {
  sessionRef: string;
  examAttemptId: string;
  studentId: string;
  config: NonNullable<CreateSessionInput["config"]>;
  token: string;
  startedAt: string;
  endedAt?: string;
  flags: ProctoringFlag[];
  identity?: VerifyIdentityResult;
}

const sessions = new Map<string, MockSession>();

/** Weighted mix of flag types seen in a typical online exam. */
const FLAG_MIX: Array<{ type: ProctoringFlagType; weight: number; severity: FlagSeverity; note: string }> = [
  { type: "gaze_away", weight: 35, severity: "low", note: "Eye-tracking: gaze left the screen for >3s" },
  { type: "tab_switch", weight: 25, severity: "medium", note: "Browser tab/window lost focus" },
  { type: "no_face", weight: 15, severity: "medium", note: "No face detected in webcam frame" },
  { type: "audio_detected", weight: 12, severity: "low", note: "Speech detected on microphone" },
  { type: "multiple_faces", weight: 8, severity: "high", note: "More than one face detected" },
  { type: "phone_detected", weight: 5, severity: "high", note: "Mobile phone detected in frame" },
];
const TOTAL_WEIGHT = FLAG_MIX.reduce((s, f) => s + f.weight, 0);

function pickFlag(seed: number) {
  let r = seed % TOTAL_WEIGHT;
  for (const f of FLAG_MIX) {
    if (r < f.weight) return f;
    r -= f.weight;
  }
  return FLAG_MIX[0]!;
}

function summarise(s: MockSession): SessionSummary {
  const bySeverity: Record<FlagSeverity, number> = { low: 0, medium: 0, high: 0 };
  const byType: Partial<Record<ProctoringFlagType, number>> = {};
  for (const f of s.flags) {
    bySeverity[f.severity]++;
    byType[f.type] = (byType[f.type] ?? 0) + 1;
  }
  const riskScore = Math.min(100, bySeverity.low * 3 + bySeverity.medium * 8 + bySeverity.high * 20);
  const recommendation = riskScore >= 60 ? "terminate" : riskScore >= 25 ? "review" : "clear";
  return { totalFlags: s.flags.length, bySeverity, byType, riskScore, recommendation, startedAt: s.startedAt, endedAt: s.endedAt };
}

function getSession(sessionRef: string): MockSession {
  const s = sessions.get(sessionRef);
  if (!s) throw new Error(`[adapters] mock proctoring session ${sessionRef} not found (sessions are in-memory; restart lost it?)`);
  return s;
}

export const mockProctoring: ProctoringAdapter = {
  name: "mock",

  async createSession(input: CreateSessionInput): Promise<CreateSessionResult> {
    // Deterministic ref per attempt so re-entering an exam reuses the same session.
    const sessionRef = `proc_mock_${createHash("sha256").update(input.examAttemptId).digest("hex").slice(0, 16)}`;
    const token = createHash("sha256").update(`${sessionRef}:${input.studentId}:mock`).digest("hex").slice(0, 32);
    const existing = sessions.get(sessionRef);
    if (!existing) {
      sessions.set(sessionRef, {
        sessionRef,
        examAttemptId: input.examAttemptId,
        studentId: input.studentId,
        config: { recordVideo: true, eyeTracking: true, lockdown: true, identityCheck: true, durationMinutes: 120, ...(input.config ?? {}) },
        token,
        startedAt: new Date().toISOString(),
        flags: [],
      });
    }
    mockLog("proctoring", "createSession", `${sessionRef} for attempt ${input.examAttemptId}`, { ...input, sessionRef });
    return { sessionRef, token };
  },

  async verifyIdentity(input: VerifyIdentityInput): Promise<VerifyIdentityResult> {
    const s = getSession(input.sessionRef);
    // Score derived from the photo bytes so the same photo always gives the same result; most photos pass.
    const h = fnv1a(input.photoDataUrl.slice(0, 4096));
    const faceMatchScore = Math.round((0.62 + (h % 38) / 100) * 100) / 100; // 0.62 .. 0.99
    const livenessPassed = input.photoDataUrl.length > 100; // anything that is not an empty capture
    const passed = faceMatchScore >= 0.7 && livenessPassed;
    const result = { faceMatchScore, passed, livenessPassed };
    s.identity = result;
    mockLog("proctoring", "verifyIdentity", `${input.sessionRef} score=${faceMatchScore} passed=${passed} idDoc=${Boolean(input.idDocDataUrl)}`, result);
    return result;
  },

  async recordEvent(event: ProctoringEvent): Promise<ProctoringFlag> {
    const s = getSession(event.sessionRef);
    const at = event.at ?? new Date().toISOString();
    const flag: ProctoringFlag = {
      id: `flag_${s.flags.length + 1}_${Date.now().toString(36)}`,
      type: event.type,
      severity: event.severity,
      at,
      t: Math.max(0, Math.round((Date.parse(at) - Date.parse(s.startedAt)) / 1000)),
      note: FLAG_MIX.find((f) => f.type === event.type)?.note,
      meta: event.meta,
    };
    s.flags.push(flag);
    mockLog("proctoring", "recordEvent", `${event.sessionRef} ${event.type} (${event.severity})`, flag);
    return flag;
  },

  async getFlags(sessionRef: string): Promise<ProctoringFlag[]> {
    return getSession(sessionRef).flags.slice();
  },

  async endSession(sessionRef: string): Promise<EndSessionResult> {
    const s = getSession(sessionRef);
    s.endedAt = s.endedAt ?? new Date().toISOString();
    const summary = summarise(s);
    const videoRef = s.config.recordVideo ? `proctoring/mock/${sessionRef}/recording.webm` : undefined;
    mockLog("proctoring", "endSession", `${sessionRef} flags=${summary.totalFlags} risk=${summary.riskScore} -> ${summary.recommendation}`, { videoRef, summary });
    return { videoRef, summary };
  },

  async simulateFlags(sessionRef: string, count: number): Promise<ProctoringFlag[]> {
    const s = getSession(sessionRef);
    const duration = (s.config.durationMinutes ?? 120) * 60;
    const start = Date.parse(s.startedAt);
    const base = fnv1a(sessionRef);
    const created: ProctoringFlag[] = [];
    for (let i = 0; i < count; i++) {
      const seed = fnv1a(`${base}:${s.flags.length + i}`);
      const pick = pickFlag(seed);
      const t = Math.floor((seed % 1000) / 1000 * duration);
      const flag: ProctoringFlag = {
        id: `flag_${s.flags.length + 1}_${seed.toString(36)}`,
        type: pick.type,
        severity: pick.severity,
        at: new Date(start + t * 1000).toISOString(),
        t,
        note: pick.note,
        meta: pick.type === "gaze_away" ? { direction: ["left", "right", "down"][seed % 3], seconds: 3 + (seed % 9) } : undefined,
      };
      s.flags.push(flag);
      created.push(flag);
    }
    s.flags.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
    mockLog("proctoring", "simulateFlags", `${sessionRef} +${count} flags (total ${s.flags.length})`, created);
    return created;
  },
};

/** Test helper: drop all in-memory sessions. */
export function resetMockProctoring(): void {
  sessions.clear();
}
