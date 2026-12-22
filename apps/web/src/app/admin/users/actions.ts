"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { sendPasswordEmail } from "@/lib/password";
import { adminCtx, appUrl, audit, fail, formObject, loadAdapters, ok, randomHex, sha256, type ActionResult } from "../_components/p2-lib";
import type { Json } from "@/lib/db/types";

import { API_SCOPES } from "./constants";

const uuid = z.string().uuid();
const rolesSchema = z.array(z.enum(["super_admin", "admin", "faculty", "mentor", "evaluator", "proctor", "helpdesk", "student", "applicant"]));

function tempPassword() {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", lower = "abcdefghjkmnpqrstuvwxyz", digits = "23456789", sym = "!@#$%&*";
  const pick = (s: string) => s[Math.floor(Math.random() * s.length)];
  const all = upper + lower + digits + sym;
  return [pick(upper), pick(lower), pick(digits), pick(sym), ...Array.from({ length: 10 }, () => pick(all))].sort(() => Math.random() - 0.5).join("");
}

const createSchema = z.object({ full_name: z.string().min(2).max(120), email: z.string().email(), mobile: z.string().max(20).optional() });
export async function createStaffUser(fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const parsed = createSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const roles = rolesSchema.safeParse(fd.getAll("roles"));
  if (!roles.success || !roles.data.length) return fail("Pick at least one role");
  if (roles.data.includes("super_admin") && !user.roles.includes("super_admin")) return fail("Only a super admin can grant super_admin");
  const password = tempPassword();
  const { data: created, error } = await admin.auth.admin.createUser({ email: parsed.data.email.toLowerCase(), password, email_confirm: true, user_metadata: { full_name: parsed.data.full_name } });
  if (error || !created.user) return fail(error?.message ?? "Could not create auth user");
  const id = created.user.id;
  const { error: perr } = await admin.from("profiles").upsert({ id, email: parsed.data.email.toLowerCase(), full_name: parsed.data.full_name, mobile: parsed.data.mobile || null, roles: roles.data, identity_provider: "email", is_active: true }, { onConflict: "id" });
  if (perr) return fail(perr.message);
  const adapters = await loadAdapters();
  let emailed = false;
  try {
    await adapters?.email?.send({ to: parsed.data.email, subject: "Your SSU Online staff account", text: `Dear ${parsed.data.full_name},\n\nA staff account (${roles.data.join(", ")}) has been created for you on SSU Online.\nSign in at ${appUrl()}/login with this temporary password: ${password}\nYou will be asked to set up MFA (authenticator app) on first login.\n\n— Centre for Distance and Online Education` });
    emailed = true;
  } catch { /* mock/real email failure is non-fatal */ }
  await audit("admin.user.create", "profile", id, { roles: roles.data, emailed });
  revalidatePath("/admin/users");
  return ok(`Staff user created${emailed ? " and welcome email sent" : ""}`, { secret: password, extra: `Temporary password for ${parsed.data.email}. Staff must enrol MFA on first login.` });
}

export async function updateRoles(userId: string, fd: FormData): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  const roles = rolesSchema.safeParse(fd.getAll("roles"));
  if (!roles.success || !roles.data.length) return fail("Pick at least one role");
  if (roles.data.includes("super_admin") && !user.roles.includes("super_admin")) return fail("Only a super admin can grant super_admin");
  if (userId === user.id && !roles.data.some((r) => r === "admin" || r === "super_admin")) return fail("You cannot remove your own admin role");
  const { error } = await admin.from("profiles").update({ roles: roles.data }).eq("id", userId);
  if (error) return fail(error.message);
  await audit("admin.user.roles", "profile", userId, { roles: roles.data });
  revalidatePath("/admin/users");
  return ok("Roles updated");
}

export async function setUserActive(userId: string, active: boolean): Promise<ActionResult> {
  const { admin, user } = await adminCtx();
  if (userId === user.id) return fail("You cannot deactivate yourself");
  const { error } = await admin.from("profiles").update({ is_active: active }).eq("id", userId);
  if (error) return fail(error.message);
  const { error: aerr } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
  if (aerr) return fail(`Profile updated but auth ban failed: ${aerr.message}`);
  await audit(active ? "admin.user.reactivate" : "admin.user.deactivate", "profile", userId);
  revalidatePath("/admin/users");
  return ok(active ? "User reactivated" : "User deactivated and sign-in blocked");
}

export async function forcePasswordReset(userId: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const { data: p } = await admin.from("profiles").select("email, full_name").eq("id", userId).maybeSingle();
  if (!p?.email) return fail("User has no email");
  const link = await sendPasswordEmail(p.email, "admin", p.full_name);
  if (!link) return fail("No sign-in account exists for this email");
  await audit("admin.user.password_reset", "profile", userId);
  return ok("Recovery link generated and emailed", { secret: link, extra: "Recovery link (also emailed to the user)." });
}

const entraSchema = z.object({ upn: z.string().email() });
/** Stores the Entra ID UPN on the profile (address JSON key `entra_upn`) and marks the identity provider. */
export async function linkEntra(userId: string, fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const parsed = entraSchema.safeParse(formObject(fd));
  if (!parsed.success) return fail("Enter a valid Entra UPN (user@tenant)");
  const { data: p } = await admin.from("profiles").select("address").eq("id", userId).maybeSingle();
  const address = { ...((p?.address as Record<string, unknown> | null) ?? {}), entra_upn: parsed.data.upn.toLowerCase() };
  const { error } = await admin.from("profiles").update({ identity_provider: "entra", address: address as Json }).eq("id", userId);
  if (error) return fail(error.message);
  await audit("admin.user.link_entra", "profile", userId, { upn: parsed.data.upn });
  revalidatePath("/admin/users");
  return ok("Entra ID linked (SSO via Azure provider must be enabled in Supabase Auth)");
}

/* ---------------- API keys ---------------- */
const keySchema = z.object({ name: z.string().min(2).max(80) });
export async function createApiKey(fd: FormData): Promise<ActionResult> {
  const { admin } = await adminCtx();
  const parsed = keySchema.safeParse(formObject(fd));
  if (!parsed.success) return fail("Name required");
  const scopes = fd.getAll("scopes").filter((s): s is string => typeof s === "string" && (API_SCOPES as readonly string[]).includes(s));
  if (!scopes.length) return fail("Pick at least one scope");
  const plain = `ssu_live_${randomHex(16)}`;
  const prefix = plain.slice(0, 16);
  const { data, error } = await admin.from("api_keys").insert({ name: parsed.data.name, key_hash: sha256(plain), prefix, scopes, active: true }).select("id").single();
  if (error) return fail(error.message);
  await audit("admin.api_key.create", "api_key", data.id, { name: parsed.data.name, scopes, prefix });
  revalidatePath("/admin/users/api-keys");
  return ok("API key created — copy it now", { secret: plain, extra: `Send as "Authorization: Bearer <key>" or "x-api-key" to /api/v1/*. Scopes: ${scopes.join(", ")}` });
}

export async function revokeApiKey(id: string): Promise<ActionResult> {
  const { admin } = await adminCtx();
  if (!uuid.safeParse(id).success) return fail("Invalid id");
  const { error } = await admin.from("api_keys").update({ active: false }).eq("id", id);
  if (error) return fail(error.message);
  await audit("admin.api_key.revoke", "api_key", id);
  revalidatePath("/admin/users/api-keys");
  return ok("API key revoked");
}
