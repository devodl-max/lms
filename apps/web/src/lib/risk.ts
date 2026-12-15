import "server-only";

export type Risk = { score: number; level: "low" | "medium" | "high"; reasons: string[] };
type RpcClient = { rpc: (fn: "dropout_risk_many", args: { p_student_ids: string[] }) => PromiseLike<{ data: { student_id: string; score: number; level: string; reasons: unknown }[] | null; error: { message: string } | null }> };

/** Dropout risk for many learners in one database call (chunks of 500). Missing learners are treated as low. */
export async function riskMap(db: unknown, studentIds: string[]): Promise<Map<string, Risk>> {
  const out = new Map<string, Risk>();
  const ids = Array.from(new Set(studentIds));
  for (let i = 0; i < ids.length; i += 500) {
    const { data, error } = await (db as RpcClient).rpc("dropout_risk_many", { p_student_ids: ids.slice(i, i + 500) });
    if (error) console.warn("[risk] dropout_risk_many failed", error.message);
    for (const r of data ?? []) out.set(r.student_id, { score: Number(r.score ?? 0), level: (r.level as Risk["level"]) ?? "low", reasons: Array.isArray(r.reasons) ? (r.reasons as string[]) : [] });
  }
  return out;
}
