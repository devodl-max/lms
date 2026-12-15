import { NextResponse, type NextRequest } from "next/server";
import { admissionsEnabled } from "@/lib/features";
import { cookies } from "next/headers";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { STATUS_COOKIE_PREFIX, TRACKING_COOKIE } from "@/lib/apply";
import { isKnownDocType } from "@/lib/apply-catalog";
import type { Json } from "@/lib/db/types";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/**
 * POST multipart/form-data { trackingId, type, file } → uploads to Storage bucket `application-docs/<tracking_id>/<type>-<ts>.<ext>`
 * and inserts/updates the `application_documents` row. Used by the wizard (draft cookie) and the tracker's re-upload (status cookie / owner).
 */
export async function POST(req: NextRequest) {
  if (!admissionsEnabled()) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  const form = await req.formData();
  const trackingId = String(form.get("trackingId") ?? "");
  const type = String(form.get("type") ?? "");
  const file = form.get("file");
  if (!trackingId || !isKnownDocType(type) || !(file instanceof File)) return NextResponse.json({ ok: false, error: "Invalid upload request" }, { status: 400 });
  if (file.size === 0 || file.size > MAX_BYTES) return NextResponse.json({ ok: false, error: "File must be between 1 byte and 10 MB" }, { status: 400 });
  const ext = ALLOWED[file.type];
  if (!ext) return NextResponse.json({ ok: false, error: "Only JPG, PNG, WEBP or PDF files are accepted" }, { status: 400 });

  const admin = createAdminClient();
  const { data: app } = await admin.from("applications").select("id, status, user_id, email").eq("tracking_id", trackingId).maybeSingle();
  if (!app) return NextResponse.json({ ok: false, error: "Application not found" }, { status: 404 });

  // Authorisation: draft cookie, status-tracker cookie, or signed-in owner/admin.
  const jar = await cookies();
  let allowed = jar.get(TRACKING_COOKIE)?.value === trackingId || jar.get(STATUS_COOKIE_PREFIX + trackingId)?.value === "1";
  if (!allowed) {
    const user = await getSessionUser();
    allowed = !!user && (user.id === app.user_id || (!!app.email && app.email === user.email) || user.roles.some((r) => ["admin", "super_admin"].includes(r)));
  }
  if (!allowed) return NextResponse.json({ ok: false, error: "Not allowed" }, { status: 403 });

  const { data: existing } = await admin.from("application_documents").select("id, verification_status").eq("application_id", app.id).eq("type", type).maybeSingle();
  if (app.status !== "DRAFT" && !(existing && existing.verification_status === "reupload_requested") && !existing) {
    // after submission only re-uploads requested by the verifier (or replacing an existing doc) are allowed
    return NextResponse.json({ ok: false, error: "This application is already submitted" }, { status: 409 });
  }
  if (app.status !== "DRAFT" && existing && !["reupload_requested", "rejected", "pending"].includes(existing.verification_status)) {
    return NextResponse.json({ ok: false, error: "This document has already been accepted" }, { status: 409 });
  }

  const path = `${trackingId}/${type}-${Date.now()}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error: upErr } = await admin.storage.from("application-docs").upload(path, bytes, { contentType: file.type, upsert: true });
  if (upErr) return NextResponse.json({ ok: false, error: upErr.message }, { status: 500 });

  let document;
  if (existing) {
    const { data, error } = await admin.from("application_documents").update({ file_ref: path, verification_status: "pending", remark: null, verifier_id: null }).eq("id", existing.id).select("id, type, file_ref, verification_status, remark").single();
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    document = data;
  } else {
    const { data, error } = await admin.from("application_documents").insert({ application_id: app.id, type, file_ref: path }).select("id, type, file_ref, verification_status, remark").single();
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    document = data;
  }
  // mirror in applications.documents jsonb for quick reads
  const { data: cur } = await admin.from("applications").select("documents").eq("id", app.id).single();
  const docs = { ...((cur?.documents as Record<string, Json>) ?? {}), [type]: { path, uploaded_at: new Date().toISOString(), status: "pending" } };
  await admin.from("applications").update({ documents: docs as Json }).eq("id", app.id);
  await logActivity(existing ? "application.document_reuploaded" : "application.document_uploaded", "application", app.id, { type, path }, { system: true, userId: app.user_id ?? undefined });
  return NextResponse.json({ ok: true, document });
}
