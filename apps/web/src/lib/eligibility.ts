/**
 * Programme eligibility — pure functions (unit-tested in eligibility.test.ts).
 *
 * `programs.eligibility_criteria` has been written in several shapes; all are accepted:
 *   level:      required_level ("10th" | "12th" | "10+2" | "graduation") or min_qualification
 *   minimum %:  min_percent | min_percentage | min_graduation_percent | min_12th_percent (applied to the qualifying level)
 *   per level:  min_percentage_by_level { "12th": 45, "graduation": 50 }
 *   text:       description | note | notes
 * Programme level (UG/PG) decides the qualifying exam when nothing else is given.
 */
export type AcademicRow = {
  level: "10th" | "12th" | "graduation" | "post_graduation";
  board: string;
  year: string;
  /** Percentage used for eligibility (entered, or converted from CGPA). */
  percentage: string;
  stream?: string;
  institution?: string;
  status?: "passed" | "appearing";
  score_type?: "percentage" | "cgpa";
  cgpa?: string;
  cgpa_scale?: string;
  mode?: "regular" | "distance" | "online";
  roll_no?: string;
};
export type Eligibility = { ok: boolean; warnings: string[]; checked_at: string };

type Obj = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) || 0 : 0);
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

export type NormalizedCriteria = { qual: "12th" | "graduation"; minPct: number; byLevel: Partial<Record<AcademicRow["level"], number>>; note: string; subjects: string[] };

export function normalizeCriteria(criteria: unknown, programLevel?: string | null): NormalizedCriteria {
  const c = obj(criteria);
  const rawLevel = String(c.required_level ?? c.min_qualification ?? "").toLowerCase();
  const qual: NormalizedCriteria["qual"] = rawLevel.includes("grad") ? "graduation" : rawLevel ? "12th" : programLevel === "PG" ? "graduation" : "12th";
  const minPct = num(c.min_percent) || num(c.min_percentage) || num(qual === "graduation" ? c.min_graduation_percent : c.min_12th_percent);
  const byLevel: NormalizedCriteria["byLevel"] = {};
  for (const [k, v] of Object.entries(obj(c.min_percentage_by_level))) if (k === "10th" || k === "12th" || k === "graduation") byLevel[k] = num(v);
  if (num(c.min_12th_percent)) byLevel["12th"] = num(c.min_12th_percent);
  if (num(c.min_graduation_percent)) byLevel.graduation = num(c.min_graduation_percent);
  const note = [c.description, c.note, c.notes].find((x) => typeof x === "string" && x.trim()) as string | undefined;
  const subjects = Array.isArray(c.required_subjects) ? (c.required_subjects as unknown[]).map(String).filter(Boolean) : [];
  return { qual, minPct, byLevel, note: note ?? "", subjects };
}

/** One-line summary shown on programme cards and the wizard. */
export function eligibilitySummary(criteria: unknown, level?: string | null): string {
  const n = normalizeCriteria(criteria, level);
  const pct = n.byLevel[n.qual] ?? n.minPct;
  const base = `${n.qual === "graduation" ? "Bachelor's degree" : "10+2 (any stream)"} from a recognised board/university${pct ? ` with at least ${pct}% marks` : ""}.`;
  return n.note ? `${base} ${n.note}.`.replace(/\.\.$/, ".") : base;
}

/** Soft check: returns warnings; never blocks submission (verifiers decide). */
export function checkEligibility(criteria: unknown, history: AcademicRow[], level?: string | null, extra: { subjectsConfirmed?: boolean } = {}): Eligibility {
  const n = normalizeCriteria(criteria, level);
  const warnings: string[] = [];
  const find = (lvl: AcademicRow["level"]) => history.find((h) => h.level === lvl && h.board && h.year);
  const need: AcademicRow["level"][] = n.qual === "graduation" ? ["10th", "12th", "graduation"] : ["10th", "12th"];
  const label = (lvl: AcademicRow["level"]) => (lvl === "graduation" ? "Graduation" : lvl === "post_graduation" ? "Post-graduation" : lvl);
  for (const lvl of need) {
    const row = find(lvl);
    if (!row) {
      warnings.push(`${label(lvl)} details are missing (required for this programme).`);
      continue;
    }
    if (row.status === "appearing") {
      warnings.push(`${label(lvl)} result awaited — admission will be provisional until the final marksheet is submitted.`);
      continue;
    }
    const pct = num(row.percentage);
    const threshold = n.byLevel[lvl] ?? (lvl === n.qual ? n.minPct : 0);
    if (threshold && pct < threshold) warnings.push(`${label(lvl)} marks ${pct}% are below the minimum ${threshold}%.`);
    if (pct > 100) warnings.push(`${label(lvl)} percentage ${pct}% looks wrong — enter a value up to 100.`);
    const year = Number(row.year);
    if (year && (year < 1950 || year > new Date().getFullYear())) warnings.push(`Check the passing year for ${lvl} (${row.year}).`);
  }
  if (n.subjects.length && extra.subjectsConfirmed === false) warnings.push(`This programme needs ${n.subjects.join(", ")} at 10+2 or graduation — you have not confirmed it.`);
  return { ok: warnings.length === 0, warnings, checked_at: new Date().toISOString() };
}

/** Accepts every stored history shape (wizard: level "10th"/percentage/board; seed/imports: "10"/percent/university). */
export function normalizeHistory(rows: unknown): AcademicRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => {
    const o = obj(r);
    const raw = String(o.level ?? "").toLowerCase();
    const level: AcademicRow["level"] = raw.startsWith("post") || raw === "pg" ? "post_graduation" : raw.startsWith("grad") || raw.includes("degree") ? "graduation" : raw.startsWith("12") || raw.includes("10+2") || raw.includes("higher") || raw.includes("diploma") ? "12th" : "10th";
    return { level, board: String(o.board ?? o.university ?? o.institution ?? ""), year: String(o.year ?? ""), percentage: String(o.percentage ?? o.percent ?? o.marks ?? ""), status: o.status === "appearing" ? "appearing" : undefined };
  });
}
