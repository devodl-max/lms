import "server-only";
/** Shared incident query for the proctor incidents page and the CSV export. */
import { createAdminClient } from "@/lib/supabase/server";
import { attemptCode, parseFlags, type AttemptFlag, type FlagSeverity } from "./types";
import { summariseFlags } from "./proctoring";

export type IncidentFilters = { status?: string; severity?: string; exam?: string; from?: string; to?: string; q?: string };

export type Incident = {
  attemptId: string;
  code: string;
  status: string;
  examId: string;
  subject: string;
  subjectCode: string;
  examDate: string;
  startedAt: string | null;
  submittedAt: string | null;
  ip: string | null;
  flags: AttemptFlag[];
  bySeverity: Record<FlagSeverity, number>;
  riskScore: number;
  recommendation: string;
  lastFlag: AttemptFlag | null;
  faceMatch: number | null;
  retentionUntil: string | null;
  legalHold: boolean;
  notes: number;
};

const SEV_RANK: Record<string, number> = { low: 1, medium: 2, high: 3 };

export async function loadIncidents(f: IncidentFilters, limit = 500): Promise<{ incidents: Incident[]; exams: { id: string; label: string }[] }> {
  const admin = createAdminClient();
  let q = admin
    .from("exam_attempts")
    .select("id, exam_id, status, started_at, submitted_at, ip, flags, identity_check, created_at, exams(starts_at, subjects(code, name)), proctoring_sessions(retention_until, legal_hold, proctor_notes)")
    .in("status", ["in_progress", "submitted", "terminated", "auto_submitted"])
    .order("created_at", { ascending: false })
    .limit(limit);
  if (f.status) q = q.eq("status", f.status);
  if (f.exam) q = q.eq("exam_id", f.exam);
  if (f.from) q = q.gte("created_at", new Date(f.from).toISOString());
  if (f.to) q = q.lte("created_at", new Date(new Date(f.to).getTime() + 86_400_000).toISOString());
  const { data } = await q;
  const minSev = SEV_RANK[f.severity ?? ""] ?? 0;
  const needle = (f.q ?? "").replace(/-/g, "").toLowerCase();
  const incidents: Incident[] = [];
  const examsMap = new Map<string, string>();
  for (const row of data ?? []) {
    const exam = row.exams as unknown as { starts_at: string; subjects: { code: string; name: string } | null } | null;
    const ps = (Array.isArray(row.proctoring_sessions) ? row.proctoring_sessions[0] : row.proctoring_sessions) as { retention_until: string; legal_hold: boolean; proctor_notes: unknown } | null | undefined;
    const flags = parseFlags(row.flags);
    if (exam) examsMap.set(row.exam_id, `${exam.subjects?.name ?? "Exam"} · ${exam.starts_at.slice(0, 10)}`);
    const terminated = row.status === "terminated";
    if (!flags.length && !terminated) continue;
    if (minSev && !flags.some((fl) => (SEV_RANK[fl.severity] ?? 0) >= minSev) && !terminated) continue;
    const code = attemptCode(row.id);
    if (needle && !code.toLowerCase().startsWith(needle) && !row.id.replace(/-/g, "").toLowerCase().startsWith(needle)) continue;
    const summary = summariseFlags(flags);
    const sorted = flags.slice().sort((a, b) => (Date.parse(b.at ?? "") || (b.t ?? 0)) - (Date.parse(a.at ?? "") || (a.t ?? 0)));
    incidents.push({
      attemptId: row.id,
      code,
      status: row.status,
      examId: row.exam_id,
      subject: exam?.subjects?.name ?? "—",
      subjectCode: exam?.subjects?.code ?? "",
      examDate: exam?.starts_at ?? row.created_at,
      startedAt: row.started_at,
      submittedAt: row.submitted_at,
      ip: row.ip,
      flags,
      bySeverity: summary.bySeverity,
      riskScore: summary.riskScore,
      recommendation: summary.recommendation,
      lastFlag: sorted[0] ?? null,
      faceMatch: typeof (row.identity_check as { face_match_score?: number } | null)?.face_match_score === "number" ? (row.identity_check as { face_match_score: number }).face_match_score : null,
      retentionUntil: ps?.retention_until ?? null,
      legalHold: !!ps?.legal_hold,
      notes: Array.isArray(ps?.proctor_notes) ? ps!.proctor_notes.length : 0,
    });
  }
  return { incidents, exams: [...examsMap.entries()].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label)) };
}

export function incidentsToCsv(rows: Incident[]) {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["attempt_code", "attempt_id", "status", "subject", "subject_code", "exam_date", "started_at", "submitted_at", "ip", "flags_total", "flags_low", "flags_medium", "flags_high", "risk_score", "recommendation", "last_flag_type", "last_flag_at", "face_match_score", "retention_until", "legal_hold", "proctor_notes", "flag_types"];
  const lines = rows.map((r) => [r.code, r.attemptId, r.status, r.subject, r.subjectCode, r.examDate, r.startedAt, r.submittedAt, r.ip, r.flags.length, r.bySeverity.low, r.bySeverity.medium, r.bySeverity.high, r.riskScore, r.recommendation, r.lastFlag?.type ?? "", r.lastFlag?.at ?? "", r.faceMatch ?? "", r.retentionUntil ?? "", r.legalHold ? "yes" : "no", r.notes, r.flags.map((f) => f.type).join("|")].map(esc).join(","));
  return [header.join(","), ...lines].join("\r\n");
}
