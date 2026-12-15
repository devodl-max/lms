import "server-only";
import type { AdminClient, SP } from "./p2-lib";
import { spStr } from "./p2-lib";
import type { PickerOption } from "./p2-pickers";

export type PickerState = {
  program: string;
  batch: string;
  bs: string;
  programs: PickerOption[];
  batches: PickerOption[];
  semesters: PickerOption[];
  /** Resolved batch-semester (when `bs` selected). */
  bsRow: { id: string; batch_id: string; semester_id: string; number: number; program_id: string; program_code: string; program_name: string; batch_label: string; results_published_at: string | null; start_date: string; end_date: string } | null;
};

/** Loads the cascade options for the picker from search params. */
export async function loadPicker(admin: AdminClient, sp: SP): Promise<PickerState> {
  const program = spStr(sp, "program");
  const batch = spStr(sp, "batch");
  const bs = spStr(sp, "bs");
  const { data: programs } = await admin.from("programs").select("id, code, name").order("code");
  let batches: PickerOption[] = [];
  let semesters: PickerOption[] = [];
  let bsRow: PickerState["bsRow"] = null;
  if (program) {
    const { data } = await admin.from("batches").select("id, intake_label, start_date").eq("program_id", program).order("start_date", { ascending: false });
    batches = (data ?? []).map((b) => ({ id: b.id, label: b.intake_label }));
  }
  if (batch) {
    const { data } = await admin.from("batch_semesters").select("id, start_date, end_date, results_published_at, semester_id, batch_id, semesters(number)").eq("batch_id", batch);
    const rows = (data ?? []).map((r) => ({ ...r, number: (r.semesters as unknown as { number: number } | null)?.number ?? 0 })).sort((a, b) => a.number - b.number);
    semesters = rows.map((r) => ({ id: r.id, label: `Semester ${r.number} (${r.start_date} → ${r.end_date})` }));
    if (bs) {
      const r = rows.find((x) => x.id === bs);
      const p = (programs ?? []).find((x) => x.id === program);
      const b = batches.find((x) => x.id === batch);
      if (r && p) bsRow = { id: r.id, batch_id: r.batch_id, semester_id: r.semester_id, number: r.number, program_id: p.id, program_code: p.code, program_name: p.name, batch_label: b?.label ?? "", results_published_at: r.results_published_at, start_date: r.start_date, end_date: r.end_date };
    }
  }
  return { program, batch, bs, programs: (programs ?? []).map((p) => ({ id: p.id, label: `${p.code} — ${p.name}` })), batches, semesters, bsRow };
}
