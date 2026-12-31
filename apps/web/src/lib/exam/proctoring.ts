import "server-only";
/**
 * Proctoring adapter access for the exam engine.
 *
 * Uses `adapters.proctoring` from `@ssu/adapters` (mock by default, `ADAPTER_PROCTORING=mettl` for the vendor).
 * Mock sessions live in memory, so `withSession` transparently recreates a session (the mock derives a
 * deterministic ref per attempt) when the adapter reports it missing after a server restart.
 */
import { adapters, type FlagSeverity, type ProctoringAdapter, type ProctoringConfig, type ProctoringFlagType, type SessionSummary } from "@ssu/adapters";

export type { FlagSeverity, ProctoringAdapter, ProctoringConfig, ProctoringFlag, ProctoringFlagType, SessionSummary } from "@ssu/adapters";

export function summariseFlags(flags: { severity: FlagSeverity; type: string }[], startedAt?: string, endedAt?: string): SessionSummary {
  const bySeverity: Record<FlagSeverity, number> = { low: 0, medium: 0, high: 0 };
  const byType: Partial<Record<ProctoringFlagType, number>> = {};
  for (const f of flags) {
    const sev = (["low", "medium", "high"] as const).includes(f.severity) ? f.severity : "low";
    bySeverity[sev] += 1;
    byType[f.type as ProctoringFlagType] = (byType[f.type as ProctoringFlagType] ?? 0) + 1;
  }
  const riskScore = Math.min(100, bySeverity.low * 3 + bySeverity.medium * 8 + bySeverity.high * 20);
  const recommendation = riskScore >= 60 ? "terminate" : riskScore >= 25 ? "review" : "clear";
  return { totalFlags: flags.length, bySeverity, byType, riskScore, recommendation, startedAt, endedAt };
}

/**
 * True while the third-party proctoring service is not configured (mock adapter). The exam pages then offer a
 * simulated camera when no webcam is available, so the whole proctored flow can be tested on any machine.
 */
export function isProctoringSimulated(): boolean {
  return proctoringVendor() === "mock";
}

/** Which proctoring runs: mock (simulated flags), inapp (SSU's own, AI in the browser) or a third-party vendor. */
export function proctoringVendor(): "mock" | "inapp" | "mettl" {
  const v = (process.env.ADAPTER_PROCTORING ?? "mock").trim().toLowerCase();
  return v === "inapp" || v === "mettl" ? v : "mock";
}

/** Resolve the proctoring adapter (real or mock per ADAPTER_PROCTORING). */
export async function getProctoring(): Promise<ProctoringAdapter> {
  return adapters.proctoring;
}

/** Translate `exams.proctoring_config` (DB JSON) into the adapter config. */
export function toAdapterConfig(cfg: unknown, durationMinutes: number): ProctoringConfig {
  const c = (cfg && typeof cfg === "object" ? cfg : {}) as Record<string, unknown>;
  return {
    recordVideo: c.record_video !== false,
    eyeTracking: c.eye_tracking !== false,
    lockdown: c.lockdown !== false,
    identityCheck: c.face_match !== false,
    durationMinutes,
  };
}

/**
 * Run an adapter call for an attempt, recreating the (in-memory) session if the adapter lost it.
 * Returns the session ref actually used so callers can persist it.
 */
export async function withSession<T>(attemptId: string, studentId: string, sessionRef: string | null | undefined, fn: (p: ProctoringAdapter, ref: string) => Promise<T>, config?: ProctoringConfig): Promise<{ result: T; sessionRef: string }> {
  const p = await getProctoring();
  let ref = sessionRef ?? null;
  if (!ref) ref = (await p.createSession({ examAttemptId: attemptId, studentId, config })).sessionRef;
  try {
    return { result: await fn(p, ref), sessionRef: ref };
  } catch (e) {
    if (!/not found/i.test(String((e as Error)?.message ?? e))) throw e;
    ref = (await p.createSession({ examAttemptId: attemptId, studentId, config })).sessionRef;
    return { result: await fn(p, ref), sessionRef: ref };
  }
}
