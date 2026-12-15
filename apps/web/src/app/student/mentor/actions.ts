"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext, tryAdmin, notify } from "../_lib/data";

/** "Request a call": logs a mentor_interactions row (channel 'request') via the service role (RLS only lets mentors insert) and notifies the mentor. */
export async function requestCall(formData: FormData) {
  const { user, enrolment, readOnly } = await getStudentContext();
  if (readOnly) return;
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);
  const preferred = String(formData.get("preferred") ?? "").trim().slice(0, 100);
  const supabase = await createClient();
  const { data: ma } = await supabase.from("mentor_assignments").select("mentor_id").eq("student_id", user.id).eq("active", true).limit(1).maybeSingle();
  if (!ma) return;
  const admin = tryAdmin();
  if (admin) {
    await admin.from("mentor_interactions").insert({ mentor_id: ma.mentor_id, student_id: user.id, channel: "request", note: `Call requested${preferred ? ` (preferred: ${preferred})` : ""}. ${note}`.trim() });
  }
  await notify(ma.mentor_id, { type: "mentor_call_request", title: `${user.full_name} requested a call`, body: `${preferred ? `Preferred: ${preferred}. ` : ""}${note}`, link: `/mentor/learners?student=${user.id}`, payload: { student_id: user.id, enrolment_id: enrolment?.enrolment_id } });
  await logActivity("mentor.call_request", "mentor", ma.mentor_id, { preferred });
  revalidatePath("/student/mentor");
}
