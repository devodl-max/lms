import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { canViewTracking } from "@/lib/apply";
import { simplePdf } from "@/lib/pdf-fallback";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Student ID card PDF via `pdf.idCard` (@ssu/pdf); a pdf-lib fallback covers any generator error. Stores the file in `certificates/` once. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/idcard/[enrolmentId]">) {
  const { enrolmentId } = await ctx.params;
  const admin = createAdminClient();
  const { data: e } = await admin.from("enrolments").select("*, programs(code,name,duration_semesters), batches(intake_label,start_date,end_date), profiles!enrolments_student_id_fkey(full_name,email,photo_url,dob,mobile)").eq("id", enrolmentId).maybeSingle();
  if (!e) return NextResponse.json({ error: "not found" }, { status: 404 });
  const user = await getSessionUser();
  const staff = !!user && user.roles.some((r) => ["admin", "super_admin", "faculty", "mentor"].includes(r));
  const owner = !!user && user.id === e.student_id;
  let viaTracker = false;
  if (!staff && !owner && e.application_id) {
    const { data: app } = await admin.from("applications").select("tracking_id, user_id, email").eq("id", e.application_id).maybeSingle();
    viaTracker = !!app && (await canViewTracking(app.tracking_id, app));
  }
  if (!staff && !owner && !viaTracker) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const program = e.programs as { code: string; name: string; duration_semesters: number } | null;
  const batch = e.batches as { intake_label: string; start_date: string; end_date: string | null } | null;
  const profile = e.profiles as { full_name: string; email: string | null; photo_url: string | null; dob: string | null; mobile: string | null } | null;
  const validTill = batch?.end_date ?? new Date(new Date(batch?.start_date ?? Date.now()).getTime() + (program?.duration_semesters ?? 4) * 182 * 86_400_000).toISOString();

  let bytes: Uint8Array | null = null;
  try {
    const { pdf } = await import("@/lib/pdf-branded");
    bytes = await pdf.idCard({
      studentName: profile?.full_name ?? "", enrolmentId: e.enrolment_id, program: program ? `${program.name} (${program.code})` : "", batch: batch?.intake_label ?? "",
      validTill, photoUrl: profile?.photo_url ?? undefined, mobile: profile?.mobile ?? "", email: e.workspace_email ?? profile?.email ?? undefined,
    });
  } catch (e2) {
    console.warn("[idcard] @ssu/pdf failed, using fallback:", (e2 as Error).message);
    bytes = null;
  }
  if (!bytes) {
    bytes = await simplePdf("Student identity card", `Online & Distance Learning · valid till ${fmtDate(validTill)}`, [
      ["Name", profile?.full_name ?? ""],
      ["Enrolment ID", e.enrolment_id],
      ["Programme", program ? `${program.name} (${program.code})` : ""],
      ["Batch", batch?.intake_label ?? ""],
      ["Date of birth", fmtDate(profile?.dob)],
      ["Email", e.workspace_email ?? profile?.email ?? ""],
      ["Status", e.status],
      ["Issued", fmtDate(new Date())],
    ]);
  }
  if (!e.id_card_ref) {
    const path = `${e.student_id}/id-card-${e.enrolment_id.replace(/\//g, "-")}.pdf`;
    const { error } = await admin.storage.from("certificates").upload(path, bytes, { contentType: "application/pdf", upsert: true });
    if (!error) await admin.from("enrolments").update({ id_card_ref: path }).eq("id", e.id);
  }
  await logActivity("enrolment.idcard_downloaded", "enrolment", e.id, {}, { userId: user?.id, system: !user });
  return new NextResponse(Buffer.from(bytes), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="id-card-${e.enrolment_id.replace(/\//g, "-")}.pdf"`, "cache-control": "private, no-store" } });
}
