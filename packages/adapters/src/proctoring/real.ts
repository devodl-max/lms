import { createHmac } from "node:crypto";
import { fetchJson, optionalEnv, requireEnv } from "../env";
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

/**
 * Mercer | Mettl proctoring. Mettl's API shape varies by contract, so the endpoint paths are
 * configurable via METTL_API_BASE and requests are HMAC-signed with METTL_SECRET as their docs describe.
 */
function mettl() {
  return {
    base: optionalEnv("METTL_API_BASE", "https://api.mettl.com/v2").replace(/\/$/, ""),
    key: requireEnv("METTL_API_KEY"),
    secret: requireEnv("METTL_SECRET"),
  };
}

function signed(params: Record<string, string>): string {
  const { key, secret } = mettl();
  const ts = Math.floor(Date.now() / 1000).toString();
  const all: Record<string, string> = { ...params, api_key: key, ts };
  const sorted = Object.keys(all)
    .sort()
    .map((k) => all[k])
    .join("");
  all.signature = createHmac("sha256", secret).update(sorted).digest("hex");
  return new URLSearchParams(all).toString();
}

function mapType(t: string): ProctoringFlagType {
  const m: Record<string, ProctoringFlagType> = {
    TAB_SWITCH: "tab_switch",
    WINDOW_FOCUS_LOST: "tab_switch",
    MULTIPLE_FACES: "multiple_faces",
    NO_FACE: "no_face",
    FACE_NOT_VISIBLE: "no_face",
    GAZE_AWAY: "gaze_away",
    LOOKING_AWAY: "gaze_away",
    AUDIO: "audio_detected",
    NOISE: "audio_detected",
    MOBILE_PHONE: "phone_detected",
  };
  return m[t.toUpperCase()] ?? "tab_switch";
}

function mapSeverity(s: string | number | undefined): FlagSeverity {
  if (typeof s === "number") return s >= 3 ? "high" : s === 2 ? "medium" : "low";
  const v = (s ?? "").toString().toLowerCase();
  return v === "high" || v === "critical" ? "high" : v === "medium" ? "medium" : "low";
}

function summarise(flags: ProctoringFlag[], startedAt?: string, endedAt?: string): SessionSummary {
  const bySeverity: Record<FlagSeverity, number> = { low: 0, medium: 0, high: 0 };
  const byType: Partial<Record<ProctoringFlagType, number>> = {};
  for (const f of flags) {
    bySeverity[f.severity]++;
    byType[f.type] = (byType[f.type] ?? 0) + 1;
  }
  const riskScore = Math.min(100, bySeverity.low * 3 + bySeverity.medium * 8 + bySeverity.high * 20);
  return {
    totalFlags: flags.length,
    bySeverity,
    byType,
    riskScore,
    recommendation: riskScore >= 60 ? "terminate" : riskScore >= 25 ? "review" : "clear",
    startedAt,
    endedAt,
  };
}

export const mettlProctoring: ProctoringAdapter = {
  name: "mettl",

  async createSession(input: CreateSessionInput): Promise<CreateSessionResult> {
    const { base } = mettl();
    const r = await fetchJson<{ sessionId: string; launchUrl: string; token: string }>(`${base}/proctoring/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: signed({
        externalRef: input.examAttemptId,
        candidateId: input.studentId,
        config: JSON.stringify(input.config ?? {}),
      }),
      label: "mettl createSession",
    });
    return { sessionRef: r.sessionId, launchUrl: r.launchUrl, token: r.token };
  },

  async verifyIdentity(input: VerifyIdentityInput): Promise<VerifyIdentityResult> {
    const { base } = mettl();
    const r = await fetchJson<{ matchScore: number; liveness: boolean }>(`${base}/proctoring/sessions/${input.sessionRef}/identity`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: signed({ photo: input.photoDataUrl, idDocument: input.idDocDataUrl ?? "" }),
      label: "mettl verifyIdentity",
    });
    const faceMatchScore = r.matchScore > 1 ? r.matchScore / 100 : r.matchScore;
    return { faceMatchScore, livenessPassed: r.liveness, passed: faceMatchScore >= 0.7 && r.liveness };
  },

  async recordEvent(event: ProctoringEvent): Promise<ProctoringFlag> {
    const { base } = mettl();
    const at = event.at ?? new Date().toISOString();
    const r = await fetchJson<{ id: string }>(`${base}/proctoring/sessions/${event.sessionRef}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: signed({ type: event.type, severity: event.severity, at, meta: JSON.stringify(event.meta ?? {}) }),
      label: "mettl recordEvent",
    });
    return { id: r.id, type: event.type, severity: event.severity, at, meta: event.meta };
  },

  async getFlags(sessionRef: string): Promise<ProctoringFlag[]> {
    const { base } = mettl();
    const r = await fetchJson<{ flags: Array<{ id: string; type: string; severity: string | number; timestamp: string; offset?: number; note?: string }> }>(
      `${base}/proctoring/sessions/${sessionRef}/flags?${signed({})}`,
      { label: "mettl getFlags" },
    );
    return (r.flags ?? []).map((f) => ({
      id: f.id,
      type: mapType(f.type),
      severity: mapSeverity(f.severity),
      at: f.timestamp,
      t: f.offset,
      note: f.note,
    }));
  },

  async endSession(sessionRef: string): Promise<EndSessionResult> {
    const { base } = mettl();
    const r = await fetchJson<{ recordingUrl?: string; startedAt?: string; endedAt?: string }>(`${base}/proctoring/sessions/${sessionRef}/end`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: signed({}),
      label: "mettl endSession",
    });
    const flags = await mettlProctoring.getFlags(sessionRef);
    return { videoRef: r.recordingUrl, summary: summarise(flags, r.startedAt, r.endedAt) };
  },

  async simulateFlags(): Promise<ProctoringFlag[]> {
    throw new Error("[adapters] simulateFlags is only available on the mock proctoring adapter");
  },
};
