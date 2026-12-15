import { ClipboardCheck, CalendarClock, CheckCircle2, AlertTriangle, Plus } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, EmptyState, StatCard } from "@/components/ui/blocks";
import { Input, Textarea, Field, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/primitives";
import { fmtDate, cn } from "@/lib/utils";
import { ActionDialog, ActionForm } from "../../_components/p2-client";
import { scheduleReview, saveReview } from "../actions";
import { REVIEW_CHECKLIST } from "../checklist";
import { ComplianceTabs } from "../tabs";

/** Periodic course review workflow: schedule per subject with a due date, tick the quality checklist, record outcome. */
export default async function CourseReviewsPage() {
  await requireRole(["admin", "super_admin"]);
  const admin = createAdminClient();
  const [{ data: reviews }, { data: subjects }, { data: staff }] = await Promise.all([
    admin.from("course_reviews").select("*, subject:subjects(code, name, program:programs(code))").order("completed_at", { ascending: true, nullsFirst: true }).order("due_date"),
    admin.from("subjects").select("id, code, name, program:programs(code)").order("code"),
    admin.from("profiles").select("id, full_name").overlaps("roles", ["faculty", "admin", "super_admin"]).order("full_name"),
  ]);
  const people = new Map((staff ?? []).map((p) => [p.id, p.full_name] as const));
  const list = reviews ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const open = list.filter((r) => !r.completed_at);
  const overdue = open.filter((r) => r.due_date && r.due_date < today);
  const nextQuarter = new Date(); nextQuarter.setMonth(nextQuarter.getMonth() + 3);

  return (
    <div>
      <PageHeader title="Course reviews" subtitle="Each subject is reviewed against the course quality framework on a fixed calendar." icon={ClipboardCheck}
        actions={
          <ActionDialog title="Schedule a course review" trigger={<Button variant="gold" size="sm"><Plus /> Schedule review</Button>} action={scheduleReview} submitLabel="Schedule">
            <Field label="Subject" required><Select name="subject_id" required>{(subjects ?? []).map((s) => <option key={s.id} value={s.id}>{s.program?.code} · {s.code} {s.name}</option>)}</Select></Field>
            <Field label="Reviewer"><Select name="reviewer_id" defaultValue=""><option value="">Unassigned</option>{(staff ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
            <Field label="Due date" required><Input type="date" name="due_date" required defaultValue={nextQuarter.toISOString().slice(0, 10)} /></Field>
          </ActionDialog>
        } />
      <ComplianceTabs active="/admin/compliance/reviews" />

      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Open reviews" value={open.length} icon={CalendarClock} tone="gold" />
        <StatCard label="Overdue" value={overdue.length} icon={AlertTriangle} tone={overdue.length ? "maroon" : "muted"} />
        <StatCard label="Completed" value={list.length - open.length} icon={CheckCircle2} tone="green" />
      </div>

      {!list.length ? <EmptyState icon={ClipboardCheck} title="No reviews scheduled" description="Schedule one review per subject each semester." /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {list.map((r) => {
            const checklist = (r.checklist ?? {}) as Record<string, boolean>;
            const done = REVIEW_CHECKLIST.filter((c) => checklist[c]).length;
            const pct = Math.round((done / REVIEW_CHECKLIST.length) * 100);
            const late = !r.completed_at && r.due_date && r.due_date < today;
            return (
              <details key={r.id} className={cn("ssu-card p-4", late && "border-destructive/40")} open={!r.completed_at && list.indexOf(r) < 2}>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3">
                  <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", r.completed_at ? "bg-green/10 text-green" : late ? "bg-destructive/10 text-destructive" : "bg-gold/20 text-maroon")}>
                    {r.completed_at ? <CheckCircle2 className="h-5 w-5" /> : <ClipboardCheck className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{r.subject?.code} · {r.subject?.name}</div>
                    <div className="text-xs text-muted-foreground">{r.completed_at ? `Completed ${fmtDate(r.completed_at)} · ${r.outcome}` : `Due ${fmtDate(r.due_date)}${late ? " · overdue" : ""}`} · {people.get(r.reviewer_id ?? "") ?? "Unassigned"}</div>
                  </div>
                  <div className="w-28"><Progress value={pct} tone={pct === 100 ? "green" : "gold"} /><div className="mt-0.5 text-right text-[10px] text-muted-foreground">{done}/{REVIEW_CHECKLIST.length}</div></div>
                </summary>
                <div className="mt-4 border-t pt-4">
                  <ActionForm action={saveReview} submitLabel="Save review">
                    <input type="hidden" name="id" value={r.id} />
                    <div className="grid gap-1.5">
                      {REVIEW_CHECKLIST.map((c, i) => (
                        <label key={c} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`c${i}`} defaultChecked={!!checklist[c]} className="h-4 w-4 accent-[#9a3b2e]" /> {c}</label>
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Outcome"><Select name="outcome" defaultValue={r.outcome ?? ""}><option value="">—</option><option value="approved">Approved</option><option value="approved_with_changes">Approved with changes</option><option value="revision_required">Revision required</option></Select></Field>
                      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="complete" defaultChecked={!!r.completed_at} className="h-4 w-4 accent-[#1f5f4a]" /> Mark review complete</label>
                    </div>
                    <Field label="Notes / actions"><Textarea name="notes" rows={3} defaultValue={r.notes ?? ""} /></Field>
                  </ActionForm>
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
