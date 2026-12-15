"use client";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { ActionDialog } from "../_components/p1-action-dialog";
import { upsertBatch, deleteBatch } from "./actions";

const STATUS_OPTS = [{ value: "upcoming", label: "Upcoming" }, { value: "running", label: "Running" }, { value: "completed", label: "Completed" }];
type BatchLite = { id: string; programId: string; intake_label: string; start_date: string; end_date: string | null; status: string };

export function BatchDialog({ programs, defaultProgramId, batch }: { programs: { id: string; label: string }[]; defaultProgramId?: string; batch?: BatchLite }) {
  return (
    <ActionDialog
      label={batch ? "" : "New batch"} icon={batch ? Pencil : Plus} variant={batch ? "ghost" : "gold"} size={batch ? "icon-sm" : "sm"}
      title={batch ? `Edit ${batch.intake_label}` : "Create batch"} description={batch ? undefined : "Semester blocks (6 months each) and the batch group are created automatically."}
      fields={[
        { name: "programId", label: "Program", type: "select", required: true, options: programs.map((p) => ({ value: p.id, label: p.label })), defaultValue: batch?.programId ?? defaultProgramId },
        { name: "intake_label", label: "Intake label", required: true, placeholder: "Jul-2026", defaultValue: batch?.intake_label },
        { name: "start_date", label: "Start date", type: "date", required: true, defaultValue: batch?.start_date },
        { name: "end_date", label: "End date", type: "date", defaultValue: batch?.end_date ?? "", hint: "Blank = computed from program duration" },
        { name: "status", label: "Status", type: "select", options: STATUS_OPTS, defaultValue: batch?.status ?? "upcoming" },
      ]}
      confirmLabel={batch ? "Save" : "Create"}
      action={(v) => upsertBatch({ id: batch?.id, programId: v.programId, intake_label: v.intake_label, start_date: v.start_date, end_date: v.end_date, status: v.status as "upcoming" | "running" | "completed" })}
    />
  );
}

export function BatchRowActions({ batch, programs }: { batch: BatchLite; programs: { id: string; label: string }[] }) {
  return (
    <>
      <BatchDialog programs={programs} batch={batch} />
      <ActionDialog label="" icon={Trash2} variant="ghost" size="icon-sm" title={`Delete ${batch.intake_label}?`} description="Only possible when no students are enrolled." confirmLabel="Delete" action={() => deleteBatch({ id: batch.id })} />
    </>
  );
}
