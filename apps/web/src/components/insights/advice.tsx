import { HeartHandshake, CheckCircle2, Send } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { fromNow } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/input";
import { ActionDialog } from "@/app/admin/_components/p2-client";
import { closeAdvice, sendAdvice } from "./actions";

/** Advice from teachers to the learner's mentor, with the mentor's follow-up. */
export async function AdviceList({ studentId, viewer, subjects }: { studentId: string; viewer: "mentor" | "faculty" | "admin"; subjects?: { id: string; code: string }[] }) {
  const db = createAdminClient();
  const { data } = await db.from("mentor_advice").select("id, advice, status, mentor_note, created_at, closed_at, faculty:profiles!mentor_advice_faculty_id_fkey(full_name), subjects(code)").eq("student_id", studentId).order("created_at", { ascending: false }).limit(20);
  const rows = (data ?? []) as unknown as { id: string; advice: string; status: string; mentor_note: string | null; created_at: string; closed_at: string | null; faculty: { full_name: string } | null; subjects: { code: string } | null }[];
  return (
    <section className="ssu-card p-4" aria-label="Advice to the mentor" data-testid="advice">
      <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold"><HeartHandshake className="h-4.5 w-4.5 text-primary" aria-hidden /><span className="flex-1">Advice to the mentor</span>
        {viewer === "faculty" ? (
          <ActionDialog title="Advise the mentor" description="The mentor gets this by email and on their dashboard." trigger={<Button size="sm" variant="gold"><Send /> Send advice</Button>} action={sendAdvice.bind(null, studentId)} submitLabel="Send">
            {subjects?.length ? <Field label="Subject"><Select name="subject_id" defaultValue={subjects[0].id}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</Select></Field> : null}
            <Field label="What should the mentor do?" required><Textarea name="advice" rows={3} required minLength={5} placeholder="e.g. Missed 3 classes and the Unit 2 quiz; please check in this week." /></Field>
          </ActionDialog>
        ) : null}
      </h2>
      {!rows.length ? <p className="text-sm text-muted-foreground">No advice yet.</p> : (
        <ul className="space-y-2">{rows.map((r) => (
          <li key={r.id} className="rounded-xl border p-3 text-sm">
            <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground"><b className="text-foreground">{r.faculty?.full_name}</b>{r.subjects ? ` · ${r.subjects.code}` : ""} · {fromNow(r.created_at)}<span className="ml-auto">{r.status === "done" ? <span className="inline-flex items-center gap-1 font-semibold" style={{ color: "var(--viz-4)" }}><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Done</span> : <b>Open</b>}</span></div>
            <p>{r.advice}</p>
            {r.mentor_note ? <p className="mt-1 text-xs text-muted-foreground">Mentor: {r.mentor_note}</p> : null}
            {viewer === "mentor" && r.status === "open" ? <div className="mt-2"><ActionDialog title="Mark advice as done" trigger={<Button size="sm" variant="outline"><CheckCircle2 /> Done</Button>} action={closeAdvice.bind(null, r.id)} submitLabel="Save"><Field label="What did you do?"><Textarea name="note" rows={2} placeholder="e.g. Called on Monday; plans to catch up by Friday." /></Field></ActionDialog></div> : null}
          </li>
        ))}</ul>
      )}
    </section>
  );
}
