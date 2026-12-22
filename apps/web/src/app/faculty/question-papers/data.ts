import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { myDistinctSubjects } from "@/lib/faculty/guard";

/** The teacher's subjects with their course outcomes, for the paper builder. */
export async function builderSubjects() {
  const subjects = await myDistinctSubjects();
  const { data } = subjects.length ? await createAdminClient().from("subject_outcomes").select("id, subject_id, code, description").in("subject_id", subjects.map((s) => s.id)).eq("kind", "CO").order("order") : { data: [] };
  return subjects.map((s) => ({ id: s.id, code: s.code, name: s.name, program: s.program?.name ?? "", semester: s.semester?.number ?? null, outcomes: (data ?? []).filter((o) => o.subject_id === s.id) }));
}
