import { Button } from "@/components/ui/button";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import type { Tables } from "@/lib/db/types";
import { createProgram, updateProgramDetails } from "./actions";

/** Server-rendered details form shared by /admin/programs/new and the Details tab. */
export function ProgramDetailsForm({ program }: { program?: Tables<"programs"> }) {
  return (
    <form action={program ? updateProgramDetails : createProgram} className="grid gap-4 sm:grid-cols-2">
      {program ? <input type="hidden" name="id" value={program.id} /> : null}
      <Field label="Code" required hint="Short, unique, e.g. MBA"><Input name="code" defaultValue={program?.code ?? ""} required maxLength={12} placeholder="MBA" className="uppercase" /></Field>
      <Field label="Level" required>
        <Select name="level" defaultValue={program?.level ?? "PG"}>{["UG", "PG", "Diploma", "Certificate"].map((l) => <option key={l}>{l}</option>)}</Select>
      </Field>
      <Field label="Name" required className="sm:col-span-2"><Input name="name" defaultValue={program?.name ?? ""} required placeholder="Master of Business Administration (Online)" /></Field>
      <Field label="Duration (semesters)" required><Input name="duration_semesters" type="number" min={1} max={12} defaultValue={program?.duration_semesters ?? 4} required /></Field>
      <Field label="Total credits" hint="Auto-summed from semesters when you save them"><Input name="total_credits" type="number" min={0} defaultValue={program?.total_credits ?? 0} /></Field>
      <Field label="Description" className="sm:col-span-2"><Textarea name="description" defaultValue={program?.description ?? ""} placeholder="Shown on the public apply page" /></Field>
      <Field label="Image URL" hint="Optional cover image (public URL or /brand/...)"><Input name="image_url" defaultValue={program?.image_url ?? ""} placeholder="/brand/ssu-iconic-building-wide.webp" /></Field>
      <Field label="Active">
        <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={program ? program.active : true} className="h-4 w-4 accent-[var(--ssu-maroon)]" /> Accepting applications</label>
      </Field>
      <div className="sm:col-span-2"><Button type="submit" variant="gold">{program ? "Save details" : "Create program"}</Button></div>
    </form>
  );
}
