"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminCtx, audit, fail, formObject, ok, type ActionResult } from "../_components/p2-lib";
import { slugify } from "@/lib/utils";
import { REVIEW_CHECKLIST } from "./checklist";

/* ---------------- Policy documents ---------------- */
const docSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  checklist_section: z.string().trim().min(1).max(10),
  title: z.string().trim().min(3).max(200),
  slug: z.string().trim().max(120).optional(),
  version: z.string().trim().min(1).max(20),
  approved_by: z.string().trim().max(120).optional(),
  effective_from: z.string().optional(),
  body_md: z.string().max(200_000).optional(),
});

export async function saveDocument(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const p = docSchema.safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid input");
  const d = p.data;
  const row = {
    checklist_section: d.checklist_section.toUpperCase(),
    title: d.title,
    slug: slugify(d.slug || d.title),
    version: d.version,
    approved_by: d.approved_by || null,
    effective_from: d.effective_from || null,
    body_md: d.body_md || null,
  };

  // Optional PDF/DOC upload stored in the private compliance bucket.
  const file = fd.get("file");
  let file_ref: string | undefined;
  if (file instanceof File && file.size > 0) {
    if (file.size > 50 * 1024 * 1024) return fail("File is larger than 50 MB");
    const path = `${row.slug}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
    const { error: upErr } = await admin.storage.from("compliance").upload(path, new Uint8Array(await file.arrayBuffer()), { contentType: file.type || "application/octet-stream", upsert: false });
    if (upErr) return fail(upErr.message);
    file_ref = path;
  }

  const payload = file_ref ? { ...row, file_ref } : row;
  const res = d.id ? await admin.from("compliance_documents").update(payload).eq("id", d.id).select("id").single() : await admin.from("compliance_documents").insert(payload).select("id").single();
  if (res.error) return fail(res.error.message.includes("duplicate") ? "A document with this slug already exists" : res.error.message);
  await audit(d.id ? "admin.compliance.document.update" : "admin.compliance.document.create", "compliance_document", res.data.id, { slug: row.slug, version: row.version });
  revalidatePath("/admin/compliance/documents");
  revalidatePath(`/policies/${row.slug}`);
  revalidatePath("/policies");
  return ok(`Saved “${row.title}” v${row.version}`, { id: res.data.id });
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data, error } = await admin.from("compliance_documents").delete().eq("id", id).select("slug").maybeSingle();
  if (error) return fail(error.message);
  await audit("admin.compliance.document.delete", "compliance_document", id, { slug: data?.slug });
  revalidatePath("/admin/compliance/documents");
  revalidatePath("/policies");
  return ok("Document deleted");
}

/* ---------------- Periodic course review workflow ---------------- */

const reviewSchema = z.object({ subject_id: z.string().uuid(), reviewer_id: z.string().uuid().optional().or(z.literal("")), due_date: z.string().min(8) });

export async function scheduleReview(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const p = reviewSchema.safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid input");
  const checklist = Object.fromEntries(REVIEW_CHECKLIST.map((c) => [c, false]));
  const { data, error } = await admin.from("course_reviews").insert({ subject_id: p.data.subject_id, reviewer_id: p.data.reviewer_id || null, due_date: p.data.due_date, checklist }).select("id").single();
  if (error) return fail(error.message);
  await audit("admin.course_review.schedule", "course_review", data.id, { subject_id: p.data.subject_id, due: p.data.due_date });
  revalidatePath("/admin/compliance/reviews");
  return ok("Review scheduled");
}

export async function saveReview(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const id = z.string().uuid().safeParse(fd.get("id"));
  if (!id.success) return fail("Missing review id");
  const checklist = Object.fromEntries(REVIEW_CHECKLIST.map((c, i) => [c, fd.get(`c${i}`) === "on"]));
  const outcome = String(fd.get("outcome") ?? "").trim() || null;
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 5000) || null;
  const complete = fd.get("complete") === "on";
  if (complete && !outcome) return fail("Choose an outcome before completing the review");
  const { error } = await admin.from("course_reviews").update({ checklist, outcome, notes, completed_at: complete ? new Date().toISOString() : null }).eq("id", id.data);
  if (error) return fail(error.message);
  await audit(complete ? "admin.course_review.complete" : "admin.course_review.update", "course_review", id.data, { outcome, done: Object.values(checklist).filter(Boolean).length });
  revalidatePath("/admin/compliance/reviews");
  return ok(complete ? "Review completed" : "Review saved");
}

/* ---------------- University compliance items (super admin) ---------------- */
const itemSchema = z.object({
  section: z.string().trim().min(1, "Choose or type a section").max(40),
  item: z.string().trim().min(3, "Describe the item").max(300),
  status: z.enum(["Planned", "In progress", "Done"]),
  where_text: z.string().trim().max(300).optional(),
  note: z.string().trim().max(500).optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
});

async function superOnly() {
  const ctx = await adminCtx();
  if (!ctx.user.roles.includes("super_admin")) throw new Error("Only a super admin can change the compliance check");
  return ctx;
}

/** Super admin adds or edits a university-specific compliance item. */
export async function saveComplianceItem(id: string | null, fd: FormData): Promise<ActionResult> {
  let ctx; try { ctx = await superOnly(); } catch (e) { return fail((e as Error).message); }
  const p = itemSchema.safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form");
  const row = { ...p.data, where_text: p.data.where_text || null, note: p.data.note || null, due_date: p.data.due_date || null, must_comply: fd.get("must_comply") === "on" };
  const { error } = id ? await ctx.admin.from("compliance_items").update(row).eq("id", z.string().uuid().parse(id)) : await ctx.admin.from("compliance_items").insert({ ...row, created_by: ctx.user.id });
  if (error) return fail(error.message);
  await audit(id ? "compliance.item.update" : "compliance.item.create", "compliance_item", id ?? undefined, { item: row.item });
  revalidatePath("/admin/compliance");
  return ok("Saved");
}

export async function deleteComplianceItem(id: string): Promise<ActionResult> {
  let ctx; try { ctx = await superOnly(); } catch (e) { return fail((e as Error).message); }
  const { error } = await ctx.admin.from("compliance_items").delete().eq("id", z.string().uuid().parse(id));
  if (error) return fail(error.message);
  await audit("compliance.item.delete", "compliance_item", id);
  revalidatePath("/admin/compliance");
  return ok("Removed");
}
