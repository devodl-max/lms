"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { getStudentContext } from "../_lib/data";

export async function saveJournalEntry(formData: FormData) {
  const { user, readOnly } = await getStudentContext();
  if (readOnly) return;
  const id = String(formData.get("id") ?? "");
  const subjectId = String(formData.get("subject_id") ?? "");
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim().slice(0, 50_000);
  const shared = formData.get("shared_with_faculty") === "on";
  if (!subjectId || !title || !body) return;
  const supabase = await createClient();
  if (id) {
    await supabase.from("journals").update({ title, body, shared_with_faculty: shared, subject_id: subjectId }).eq("id", id).eq("student_id", user.id);
    await logActivity("journal.update", "journal", id);
  } else {
    const { data } = await supabase.from("journals").insert({ student_id: user.id, subject_id: subjectId, title, body, shared_with_faculty: shared }).select("id").single();
    await logActivity("journal.create", "journal", data?.id, { subject_id: subjectId });
  }
  revalidatePath("/student/journal");
  redirect(`/student/journal?subject=${subjectId}`);
}

export async function toggleJournalShare(formData: FormData) {
  const { user } = await getStudentContext();
  const id = String(formData.get("id") ?? "");
  const shared = formData.get("shared") === "1";
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("journals").update({ shared_with_faculty: shared }).eq("id", id).eq("student_id", user.id);
  revalidatePath("/student/journal");
}

export async function deleteJournalEntry(formData: FormData) {
  const { user } = await getStudentContext();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("journals").delete().eq("id", id).eq("student_id", user.id);
  await logActivity("journal.delete", "journal", id);
  revalidatePath("/student/journal");
}
