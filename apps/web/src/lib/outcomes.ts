import "server-only";
import { createAdminClient } from "@/lib/supabase/server";

/** A subject's COs and POs plus the CO–PO map ("CO1:PO2" → 1..3). Callers check access first. */
export async function loadOutcomes(subjectId: string) {
  const db = createAdminClient();
  const { data } = await db.from("subject_outcomes").select("id, kind, code, description, bloom_level").eq("subject_id", subjectId).order("order");
  const rows = data ?? [];
  const ids = rows.filter((r) => r.kind === "CO").map((r) => r.id);
  const { data: m } = ids.length ? await db.from("outcome_map").select("co_id, po_id, level").in("co_id", ids) : { data: [] };
  const code = new Map(rows.map((r) => [r.id, r.code]));
  return { outcomes: rows.map((r) => ({ kind: r.kind as "CO" | "PO", code: r.code, description: r.description, bloom_level: r.bloom_level })), map: Object.fromEntries((m ?? []).map((x) => [`${code.get(x.co_id)}:${code.get(x.po_id)}`, x.level])) };
}
