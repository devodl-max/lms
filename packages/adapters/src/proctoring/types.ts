/**
 * mock: simulated flags for demos and tests. inapp: SSU's own proctoring (AI runs in the candidate's browser, flags and
 * evidence live in our database). mettl / ig: third-party services behind the same interface.
 */
export type ProctoringVendor = "mock" | "inapp" | "mettl" | "ig";

export type ProctoringFlagType =
  | "tab_switch"
  | "multiple_faces"
  | "no_face"
  | "gaze_away"
  | "audio_detected"
  | "phone_detected"
  | "object_detected"
  | "screen_share_stopped"
  | "multiple_monitors";

export type FlagSeverity = "low" | "medium" | "high";

export interface ProctoringConfig {
  /** Capture webcam video for the whole attempt. */
  recordVideo?: boolean;
  /** Enable eye-tracking (gaze_away flags). */
  eyeTracking?: boolean;
  /** Lock the browser / detect tab switches. */
  lockdown?: boolean;
  /** Require a photo + ID match before the exam starts. */
  identityCheck?: boolean;
  /** Attempt duration in minutes (used by mocks to space flags realistically). */
  durationMinutes?: number;
}

export interface CreateSessionInput {
  examAttemptId: string;
  studentId: string;
  config?: ProctoringConfig;
}

export interface CreateSessionResult {
  sessionRef: string;
  /** Vendor-hosted launch page; undefined for the in-app mock proctor. */
  launchUrl?: string;
  /** Opaque token the browser uses to post events. */
  token: string;
}

export interface VerifyIdentityInput {
  sessionRef: string;
  photoDataUrl: string;
  idDocDataUrl?: string;
  /**
   * In-app proctoring: the face comparison done in the candidate's browser against the reference photo on record.
   * A browser result can be tampered with, so it only decides whether a government ID is asked for; the stored
   * photos are always available to the proctor, whose decision is final.
   */
  clientMatch?: { score: number; distance: number | null; referenceFound: boolean; facesInPhoto: number };
}

export interface VerifyIdentityResult {
  /** 0..1 */
  faceMatchScore: number;
  passed: boolean;
  livenessPassed: boolean;
}

export interface ProctoringEvent {
  sessionRef: string;
  type: ProctoringFlagType;
  severity: FlagSeverity;
  /** ISO timestamp; defaults to now. */
  at?: string;
  meta?: Record<string, unknown>;
}

export interface ProctoringFlag {
  id: string;
  type: ProctoringFlagType;
  severity: FlagSeverity;
  at: string;
  /** Offset into the attempt in seconds, when known. */
  t?: number;
  note?: string;
  meta?: Record<string, unknown>;
}

export interface SessionSummary {
  totalFlags: number;
  bySeverity: Record<FlagSeverity, number>;
  byType: Partial<Record<ProctoringFlagType, number>>;
  /** 0..100, higher is more suspicious. */
  riskScore: number;
  recommendation: "clear" | "review" | "terminate";
  startedAt?: string;
  endedAt?: string;
}

export interface EndSessionResult {
  videoRef?: string;
  summary: SessionSummary;
}

export interface ProctoringAdapter {
  readonly name: ProctoringVendor;
  createSession(input: CreateSessionInput): Promise<CreateSessionResult>;
  verifyIdentity(input: VerifyIdentityInput): Promise<VerifyIdentityResult>;
  recordEvent(event: ProctoringEvent): Promise<ProctoringFlag>;
  getFlags(sessionRef: string): Promise<ProctoringFlag[]>;
  endSession(sessionRef: string): Promise<EndSessionResult>;
  /** Mock only: generate `count` realistic flags for demos. Real adapters throw. */
  simulateFlags(sessionRef: string, count: number): Promise<ProctoringFlag[]>;
}
