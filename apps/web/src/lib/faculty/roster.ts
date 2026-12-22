import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/server";
import { riskMap, type Risk } from "@/lib/risk";
import { mySubjects } from "@/lib/faculty/guard";

export type RosterRow = { id: string; name: string; email: string | null; mobile: string | null; enrolmentNo: string; programId: string; program: string; batch: string; semester: number; lastLogin: string | null; attendance: number | null; quizAvg: number | null; risk: Risk };
export type RosterProgram = { id: string; code: string; name: string; subjects: { id: string; code: string; name: string; semester: number | null }[]; students: number };

/** Learners in the teacher's subjects (programme and assigned batches), with attendance, quiz average and risk. */
export const myRoster = cache(async (): Promise<{ programs: RosterProgram[]; rows: RosterRow[] }> => {
  const rows = await mySubjects();
  const db = createAdminClient();
  const progs = new Map<string, RosterProgram>();
  for (const r of rows) {
    const p = progs.get(r.subject.program_id) ?? { id: r.subject.program_id, code: r.subject.program?.code ?? "", name: r.subject.program?.name ?? "", subjects: [], students: 0 };
    if (!p.subjects.some((s) => s.id === r.subject.id)) p.subjects.push({ id: r.subject.id, code: r.subject.code, name: r.subject.name, semester: r.subject.semester?.number ?? null });
    progs.set(p.id, p);
  }
  if (!progs.size) return { programs: [], rows: [] };
  const { data: en } = await db.from("enrolments").select("student_id, enrolment_id, program_id, batch_id, current_semester, status, batches(intake_label)").in("program_id", [...progs.keys()]).not("status", "in", "(WITHDRAWN,SUSPENDED,ALUMNI)").order("created_at", { ascending: false }).limit(5000);
  const mine = (en ?? []).filter((e) => rows.some((r) => r.subject.program_id === e.program_id && (!r.batch_id || r.batch_id === e.batch_id)));
  const byStudent = new Map<string, (typeof mine)[number]>();
  for (const e of mine) if (!byStudent.has(e.student_id)) byStudent.set(e.student_id, e);
  const ids = [...byStudent.keys()];
  if (!ids.length) return { programs: [...progs.values()], rows: [] };
  const chunk = ids.slice(0, 1000);
  const [{ data: ppl }, { data: att }, { data: qa }, risk] = await Promise.all([
    db.from("profiles").select("id, full_name, email, mobile, last_login_at").in("id", chunk),
    db.from("attendance").select("student_id, present").in("student_id", chunk).limit(50000),
    db.from("quiz_attempts").select("student_id, score, max_score").in("student_id", chunk).not("submitted_at", "is", null).limit(50000),
    riskMap(db, chunk),
  ]);
  const a = new Map<string, [number, number]>(), q = new Map<string, [number, number]>();
  for (const x of att ?? []) { const c = a.get(x.student_id) ?? [0, 0]; c[1]++; if (x.present) c[0]++; a.set(x.student_id, c); }
  for (const x of qa ?? []) { if (!x.max_score) continue; const c = q.get(x.student_id) ?? [0, 0]; c[0] += (100 * Number(x.score ?? 0)) / Number(x.max_score); c[1]++; q.set(x.student_id, c); }
  const out: RosterRow[] = (ppl ?? []).map((p) => {
    const e = byStudent.get(p.id)!; const pr = progs.get(e.program_id)!; const at = a.get(p.id), qz = q.get(p.id);
    return { id: p.id, name: p.full_name, email: p.email, mobile: p.mobile, enrolmentNo: e.enrolment_id, programId: e.program_id, program: pr.code, batch: (e.batches as unknown as { intake_label: string } | null)?.intake_label ?? "", semester: e.current_semester, lastLogin: p.last_login_at, attendance: at && at[1] ? Math.round((100 * at[0]) / at[1]) : null, quizAvg: qz && qz[1] ? Math.round(qz[0] / qz[1]) : null, risk: risk.get(p.id) ?? { score: 0, level: "low", reasons: [] } };
  }).sort((x, y) => y.risk.score - x.risk.score || x.name.localeCompare(y.name));
  for (const r of out) progs.get(r.programId)!.students++;
  return { programs: [...progs.values()].sort((x, y) => x.code.localeCompare(y.code)), rows: out };
});
