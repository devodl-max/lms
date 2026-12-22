"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminCtx, appUrl, audit, fail, formObject, ok, type ActionResult } from "../_components/p2-lib";
import type { Json } from "@/lib/db/types";
import { invalidateBrandingCache } from "@/lib/branding";

async function save(key: string, value: Json): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const { error } = await admin.from("platform_settings").upsert({ key, value, updated_by: user.id }, { onConflict: "key" });
  if (error) return fail(error.message);
  await audit("admin.settings.update", "platform_settings", key, { value });
  invalidateBrandingCache();
  revalidatePath("/admin/settings");
  return ok(`Saved ${key}`);
}

const brandingSchema = z.object({ name: z.string().min(2).max(80), short: z.string().min(2).max(30), logo: z.string().min(1) });
export async function saveBranding(fd: FormData) {
  const p = brandingSchema.safeParse(formObject(fd)); if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid");
  const { admin } = await adminCtx();
  const { data } = await admin.from("platform_settings").select("value").eq("key", "branding").maybeSingle();
  return save("branding", { ...((data?.value as Record<string, unknown>) ?? {}), ...p.data });
}

const patternSchema = z.object({ pattern: z.string().regex(/\{SEQ:\d\}/, "Pattern must contain {SEQ:n}").max(60) });
export async function saveEnrolmentPattern(fd: FormData) { const p = patternSchema.safeParse(formObject(fd)); if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid"); return save("enrolment_id_pattern", p.data.pattern); }

const numbersSchema = z.object({ mentor_cap: z.coerce.number().int().min(1).max(1000), join_button_lead_minutes: z.coerce.number().int().min(0).max(120), inactive_days_threshold: z.coerce.number().int().min(1).max(90), max_sessions: z.coerce.number().int().min(1).max(10), idle_minutes: z.coerce.number().int().min(30, "At least 30 minutes").max(720), design: z.coerce.number().int().min(1), tested: z.coerce.number().int().min(0), download_default: z.string().optional(), social_share: z.string().optional(), re_evaluation_window_days: z.coerce.number().int().min(1).max(90) });
export async function saveNumbers(fd: FormData): Promise<ActionResult> {
  const p = numbersSchema.safeParse(formObject(fd)); if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid");
  const d = p.data;
  const results = await Promise.all([
    save("mentor_cap", d.mentor_cap), save("join_button_lead_minutes", d.join_button_lead_minutes), save("inactive_days_threshold", d.inactive_days_threshold),
    save("session_limits", { max_sessions: d.max_sessions, idle_minutes: d.idle_minutes }), save("concurrent_users", { design: d.design, tested: d.tested }),
    save("download_default", false), save("social_share", d.social_share === "on"), save("re_evaluation_window_days", d.re_evaluation_window_days),
  ]);
  const bad = results.find((r) => !r.ok);
  return bad ?? ok("Platform limits saved");
}

const serverSchema = z.object({ provider: z.string().min(2), region: z.string().min(2), cdn: z.string().min(2), dr_region: z.string().optional() });
export async function saveServerLocation(fd: FormData) { const p = serverSchema.safeParse(formObject(fd)); if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid"); return save("server_location", p.data); }

/* ---------------- Retention & legal hold (shared with /admin/compliance/retention) ---------------- */
const retentionSchema = z.object({ entity: z.string().regex(/^[a-z_]{3,60}$/), retain_years: z.coerce.number().int().min(1).max(50), note: z.string().max(300).optional() });
export async function upsertRetention(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const p = retentionSchema.safeParse(formObject(fd)); if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid");
  if (["proctoring_sessions", "exam_attempts"].includes(p.data.entity) && p.data.retain_years < 5) return fail("UGC requires proctoring/exam data to be retained for at least 5 years");
  const { error } = await admin.from("data_retention").upsert({ entity: p.data.entity, retain_years: p.data.retain_years, note: p.data.note || null }, { onConflict: "entity" });
  if (error) return fail(error.message);
  await audit("admin.retention.update", "data_retention", p.data.entity, { retain_years: p.data.retain_years });
  revalidatePath("/admin/settings"); revalidatePath("/admin/compliance/retention");
  return ok(`Retention for ${p.data.entity} set to ${p.data.retain_years} years`);
}
export async function deleteRetention(entity: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  if (["proctoring_sessions", "exam_attempts", "activity_logs"].includes(entity)) return fail("This retention rule is mandatory");
  const { error } = await admin.from("data_retention").delete().eq("entity", entity);
  if (error) return fail(error.message);
  await audit("admin.retention.delete", "data_retention", entity);
  revalidatePath("/admin/settings"); revalidatePath("/admin/compliance/retention");
  return ok("Retention rule removed");
}
export async function toggleLegalHold(sessionId: string, hold: boolean): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { error } = await admin.from("proctoring_sessions").update({ legal_hold: hold }).eq("id", sessionId);
  if (error) return fail(error.message);
  await audit(hold ? "admin.legal_hold.set" : "admin.legal_hold.clear", "proctoring_session", sessionId);
  revalidatePath("/admin/compliance/retention");
  return ok(hold ? "Legal hold set — purge will skip this session" : "Legal hold cleared");
}
export async function runRetentionPurge(): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data, error } = await admin.rpc("purge_expired_data");
  if (error) return fail(error.message);
  const counts = (data ?? {}) as Record<string, number>;
  await audit("admin.retention.purge", "data_retention", undefined, counts);
  revalidatePath("/admin/settings");
  return ok(`Purge complete: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ") || "nothing to purge"}`, counts);
}

/* ---------------- Jobs ---------------- */
const JOBS = ["create-meetings", "reminders", "sync-attendance", "dropout-risk", "retention-purge", "results"] as const;
export async function runJobNow(job: string): Promise<ActionResult> {
  await adminCtx();
  if (!(JOBS as readonly string[]).includes(job)) return fail("Unknown job");
  const secret = process.env.CRON_SECRET ?? process.env.JOB_SECRET;
  if (!secret) return fail("CRON_SECRET / JOB_SECRET is not set in the environment, so jobs cannot be triggered from here. Run them via the Vercel cron or `curl -H 'Authorization: Bearer <secret>' /api/cron/<job>`.");
  try {
    const res = await fetch(`${appUrl()}/api/cron/${job}`, { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: "{}", cache: "no-store" });
    const text = await res.text();
    if (res.status === 404) return fail(`/api/cron/${job} is not deployed yet`);
    await audit("admin.job.run", "job", job, { status: res.status });
    return res.ok ? ok(`Job ${job} finished: ${text.slice(0, 300)}`) : fail(`Job ${job} failed (${res.status}): ${text.slice(0, 300)}`);
  } catch (e) {
    return fail(`Could not reach /api/cron/${job}: ${(e as Error).message}`);
  }
}

/* ---------------- Public content: tagline + founder (Stage 0 branding) ---------------- */
const taglineSchema = z.object({ tagline: z.string().trim().min(3, "Tagline is too short").max(80, "Keep the tagline under 80 characters") });
export async function saveTagline(fd: FormData): Promise<ActionResult> {
  const p = taglineSchema.safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid");
  const r = await save("tagline", p.data.tagline);
  if (r.ok) await refreshPublic();
  return r.ok ? ok("Tagline saved — pages, emails and PDFs use it from now on") : r;
}

const founderSchema = z.object({
  title: z.string().trim().min(2).max(60),
  name: z.string().trim().min(3).max(120),
  body_md: z.string().trim().min(40, "Add at least a short introduction").max(20000),
  quote: z.string().trim().max(600).optional(),
  about_url: z.string().trim().url("Enter a full URL, e.g. https://srisriuniversity.edu.in/"),
  image: z.string().trim().min(1),
  approved: z.string().optional(),
});
export async function saveFounder(fd: FormData): Promise<ActionResult> {
  const p = founderSchema.safeParse(formObject(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Invalid");
  let image = p.data.image;
  const file = fd.get("image_file");
  if (file instanceof File && file.size > 0) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return fail("Portrait must be JPEG, PNG or WebP");
    if (file.size > 3 * 1024 * 1024) return fail("Portrait must be under 3 MB");
    const { admin } = await adminCtx();
    const path = `content/founder-${Date.now()}.${file.type.split("/")[1]}`;
    const { error } = await admin.storage.from("public-assets").upload(path, new Uint8Array(await file.arrayBuffer()), { contentType: file.type });
    if (error) return fail(error.message);
    image = admin.storage.from("public-assets").getPublicUrl(path).data.publicUrl;
  }
  const value = { title: p.data.title, name: p.data.name, body_md: p.data.body_md, quote: p.data.quote ?? "", about_url: p.data.about_url, image, approved: p.data.approved === "on" };
  const r = await save("content_founder", value);
  if (r.ok) await refreshPublic();
  return r.ok ? ok(value.approved ? "Founder page saved and marked approved" : "Founder page saved (still marked as draft)") : r;
}

async function refreshPublic() {
  const { invalidateBranding } = await import("@/lib/branding");
  invalidateBranding();
  for (const p of ["/", "/about", "/about/founder", "/login", "/apply"]) revalidatePath(p);
  revalidatePath("/", "layout");
}
