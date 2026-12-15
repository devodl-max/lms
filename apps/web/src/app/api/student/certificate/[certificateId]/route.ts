import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { loadPdf, simplePdf, tryAdmin } from "@/app/student/_lib/data";

export const dynamic = "force-dynamic";

/** Streams a certificate PDF: from the `certificates` bucket when stored, else regenerates via `pdf.certificate` (fallback plain PDF). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/student/certificate/[certificateId]">) {
  const { certificateId } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { data: cert } = await supabase.from("certificates").select("*").eq("id", certificateId).maybeSingle(); // RLS: own enrolments only
  if (!cert) return NextResponse.json({ error: "not found" }, { status: 404 });
  // Only released, valid documents download: pending approval is invisible (RLS), revoked ones are refused.
  if (cert.status !== "approved") return NextResponse.json({ error: "This certificate is awaiting approval" }, { status: 404 });
  if (!cert.valid) return NextResponse.json({ error: "This certificate was revoked and can no longer be downloaded" }, { status: 410 });
  const { data: enrolment } = await supabase.from("enrolments").select("id, enrolment_id, program_id, batch_id, cgpa, student_id").eq("id", cert.enrolment_id).maybeSingle();
  if (!enrolment || enrolment.student_id !== user.id) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const fileName = `${cert.type}-${enrolment.enrolment_id.replace(/\//g, "-")}.pdf`;

  // 1. Stored file → signed URL redirect (admin client because the object owner is the issuing admin)
  if (cert.pdf_ref) {
    const admin = tryAdmin();
    const client = admin ?? supabase;
    const { data } = await client.storage.from("certificates").createSignedUrl(cert.pdf_ref, 300, { download: fileName });
    if (data?.signedUrl) {
      await logActivity("certificate.download", "certificate", cert.id, { type: cert.type });
      return NextResponse.redirect(data.signedUrl);
    }
  }

  // 2. Regenerate
  const [{ data: profile }, { data: program }, { data: batch }] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("programs").select("name, code").eq("id", enrolment.program_id).maybeSingle(),
    supabase.from("batches").select("intake_label").eq("id", enrolment.batch_id).maybeSingle(),
  ]);
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const verifyUrl = cert.verification_url ?? `${base}/verify/${cert.qr_token}`;
  const studentName = profile?.full_name ?? "Student";
  let bytes: Uint8Array | null = null;
  try {
    const pdf = await loadPdf();
    if (pdf?.certificate && (cert.type === "provisional" || cert.type === "degree")) {
      bytes = await pdf.certificate({ type: cert.type, studentName, enrolmentId: enrolment.enrolment_id, program: `${program?.name ?? ""} (${program?.code ?? ""})`, batch: batch?.intake_label ?? "", cgpa: Number(enrolment.cgpa ?? 0), issuedAt: cert.issued_at, qrToken: cert.qr_token, verifyUrl });
    }
  } catch {
    bytes = null;
  }
  if (!bytes) {
    bytes = await simplePdf(`${cert.type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} certificate`, [
      `This is to certify that ${studentName} (Enrolment ID ${enrolment.enrolment_id})`,
      `has been awarded / issued this ${cert.type} document for ${program?.name ?? ""} (${program?.code ?? ""}), batch ${batch?.intake_label ?? ""}.`,
      enrolment.cgpa ? `CGPA: ${enrolment.cgpa}` : "",
      `Issued on ${new Date(cert.issued_at).toDateString()}.`,
      "",
      `Verify online: ${verifyUrl}`,
      `Token: ${cert.qr_token}${cert.sha256 ? `   SHA-256: ${cert.sha256.slice(0, 32)}…` : ""}`,
    ]);
  }
  await logActivity("certificate.download", "certificate", cert.id, { type: cert.type, regenerated: true });
  return new NextResponse(Buffer.from(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${fileName}"`, "cache-control": "private, no-store" } });
}
