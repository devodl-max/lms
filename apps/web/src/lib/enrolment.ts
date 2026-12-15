import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notifyUser } from "@/lib/notify";
import { logActivity } from "@/lib/auth";

export type CompleteEnrolmentResult = { workspaceEmail: string | null; welcomed: boolean; mentor: string | null; skipped?: string };

/**
 * Everything that must happen automatically once a student is enrolled (called by every enrolment path:
 * online payment, offline fee, bulk import). Idempotent — safe to call again.
 *  1. Provision the university Google Workspace account (adapter; mock by default) and store it on the enrolment.
 *     With a real Workspace adapter the login email moves to the university account so "Continue with Google" opens
 *     the same LMS account; the personal email is kept on the profile for recovery.
 *  2. Welcome message (dashboard + email + SMS) with enrolment ID, university email, sign-in steps and mentor.
 *     A Workspace temporary password is emailed directly to the personal address and never stored.
 *  3. Introduce the student to their mentor.
 */
export async function completeEnrolment(enrolmentId: string): Promise<CompleteEnrolmentResult> {
  const db = createAdminClient();
  const { data: e } = await db
    .from("enrolments")
    .select("id, enrolment_id, student_id, workspace_email, program:programs(code, name), batch:batches(intake_label), profile:profiles!enrolments_student_id_fkey(id, full_name, email, mobile, address)")
    .eq("id", enrolmentId)
    .maybeSingle();
  if (!e) return { workspaceEmail: null, welcomed: false, mentor: null, skipped: "enrolment not found" };
  const profile = e.profile as { id: string; full_name: string; email: string | null; mobile: string | null; address: Record<string, unknown> | null } | null;
  const program = e.program as { code: string; name: string } | null;
  const batch = e.batch as { intake_label: string } | null;
  const personalEmail = (profile?.address?.personal_email as string | undefined) ?? profile?.email ?? null;

  // 1. Workspace account
  let workspaceEmail = e.workspace_email;
  let tempPassword: string | null = null;
  if (!workspaceEmail) {
    try {
      const { adapters } = await import("@ssu/adapters");
      const [firstName, ...rest] = (profile?.full_name || "Student").split(" ");
      const r = await adapters.workspace.provisionUser({ firstName, lastName: rest.join(" ") || "-", enrolmentId: e.enrolment_id, personalEmail: personalEmail ?? "" });
      workspaceEmail = r.email;
      tempPassword = r.created ? r.tempPassword : null;
      await db.from("enrolments").update({ workspace_email: workspaceEmail }).eq("id", e.id);
      await logActivity("enrolment.workspace_provisioned", "enrolment", e.id, { email: workspaceEmail, mode: adapters.workspace.name }, { system: true });
      if (adapters.workspace.name !== "mock" && profile) {
        await db.auth.admin.updateUserById(profile.id, { email: workspaceEmail, email_confirm: true });
        await db.from("profiles").update({ email: workspaceEmail, address: { ...(profile.address ?? {}), personal_email: personalEmail } }).eq("id", profile.id);
      }
    } catch (err) {
      console.warn("[enrolment] workspace provisioning failed:", (err as Error).message);
    }
  }

  // Mentor (assigned by enrol_from_application / import)
  const { data: ma } = await db.from("mentor_assignments").select("mentor_id, mentor:profiles!mentor_assignments_mentor_id_fkey(full_name, email)").eq("student_id", e.student_id).eq("active", true).limit(1).maybeSingle();
  const mentor = ma?.mentor as { full_name: string; email: string | null } | null;

  // 2. Welcome — once per enrolment
  const { count: already } = await db.from("activity_logs").select("id", { count: "exact", head: true }).eq("action", "enrolment.welcome_sent").eq("entity_id", e.id);
  let welcomed = false;
  if (!already) {
    const app = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
    await notifyUser({
      userId: e.student_id,
      templateKey: "welcome",
      link: "/student",
      vars: {
        name: profile?.full_name ?? "",
        enrolment_id: e.enrolment_id,
        program: program?.name ?? "",
        batch: batch?.intake_label ?? "",
        email: workspaceEmail ?? personalEmail ?? "",
        personal_email: personalEmail ?? "",
        mentor: mentor ? `${mentor.full_name}${mentor.email ? ` (${mentor.email})` : ""}` : "to be assigned",
        login_url: `${app}/login`,
      },
    });
    if (tempPassword && personalEmail) {
      try {
        const { adapters } = await import("@ssu/adapters");
        await adapters.email.send({ to: personalEmail, subject: "Your Sri Sri University Google account", text: `Your university account ${workspaceEmail} is ready.\nTemporary password: ${tempPassword}\nYou will be asked to change it at first sign-in at https://accounts.google.com.` });
      } catch (err) {
        console.warn("[enrolment] could not email workspace password:", (err as Error).message);
      }
    }
    await logActivity("enrolment.welcome_sent", "enrolment", e.id, { workspace: workspaceEmail, mentor: mentor?.full_name ?? null }, { system: true });
    welcomed = true;

    // 3. Mentor introduction
    if (ma?.mentor_id) {
      const { count: load } = await db.from("mentor_assignments").select("id", { count: "exact", head: true }).eq("mentor_id", ma.mentor_id).eq("active", true);
      await notifyUser({ userId: ma.mentor_id, templateKey: "mentor_new_learner", link: `/mentor/learners/${e.student_id}`, vars: { student: profile?.full_name ?? "", enrolment_id: e.enrolment_id, program: program?.code ?? "", batch: batch?.intake_label ?? "", load: load ?? 0 } });
    }
  }
  return { workspaceEmail: workspaceEmail ?? null, welcomed, mentor: mentor?.full_name ?? null };
}
