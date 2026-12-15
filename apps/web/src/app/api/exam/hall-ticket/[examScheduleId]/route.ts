import { NextResponse } from "next/server";
import { getBranding } from "@/lib/branding";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { pdf } from "@/lib/pdf-branded";
import { createAdminClient, getSessionUser } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { fmtDate, fmtTime } from "@/lib/utils";

export const runtime = "nodejs";

type HallTicketInput = Parameters<typeof pdf.hallTicket>[0];

const INSTRUCTIONS = [
  "Join 15 minutes before the start time and complete device, camera and identity checks.",
  "Keep a government photo ID ready; biometric (face-match) verification is mandatory.",
  "Use a laptop/desktop with webcam, microphone and a stable internet connection.",
  "The exam is AI-proctored: tab switching, multiple faces, audio and gaze are monitored.",
  "Proctoring recordings are retained for 5 years as per UGC norms.",
];

/** Minimal fallback (only used if @ssu/pdf throws, e.g. a bad photo URL in a hostile environment). */
async function fallbackPdf(input: HallTicketInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const maroon = rgb(0.604, 0.231, 0.18), gold = rgb(0.851, 0.604, 0.243), ink = rgb(0.16, 0.1, 0.08);
  page.drawRectangle({ x: 0, y: 782, width: 595, height: 60, color: maroon });
  page.drawText("SRI SRI UNIVERSITY", { x: 40, y: 814, size: 16, font: bold, color: rgb(1, 1, 1) });
  page.drawText(`Online & Distance Learning  |  ${(await getBranding()).tagline}  |  HALL TICKET`, { x: 40, y: 796, size: 10, font, color: gold });
  let y = 740;
  const line = (label: string, value: string) => {
    page.drawText(label, { x: 40, y, size: 10, font: bold, color: ink });
    page.drawText(value, { x: 180, y, size: 10, font, color: ink });
    y -= 18;
  };
  line("Hall ticket no.", input.hallTicketNo);
  line("Name", input.studentName);
  line("Enrolment ID", input.enrolmentId);
  line("Program", `${input.program} · ${input.batch}`);
  if (input.semester) line("Semester", String(input.semester));
  y -= 10;
  const cols = [40, 90, 300, 400, 480];
  ["Code", "Subject", "Date", "Time", "Duration"].forEach((h, i) => page.drawText(h, { x: cols[i]!, y, size: 9, font: bold, color: ink }));
  y -= 16;
  for (const e of input.exams) {
    [e.code ?? "", e.subject.slice(0, 40), e.date, e.time, e.duration].forEach((v, i) => page.drawText(v, { x: cols[i]!, y, size: 9, font, color: ink }));
    y -= 16;
  }
  y -= 10;
  for (const ins of input.instructions) {
    page.drawText(`• ${ins}`, { x: 44, y, size: 9, font, color: ink, maxWidth: 500 });
    y -= 16;
  }
  return doc.save();
}

export async function GET(_req: Request, ctx: { params: Promise<{ examScheduleId: string }> }) {
  const { examScheduleId } = await ctx.params;
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const admin = createAdminClient();

  const { data: schedule } = await admin
    .from("exam_schedules")
    .select("id, name, type, batch_semesters(batch_id, semesters(number), batches(intake_label, programs(code, name)))")
    .eq("id", examScheduleId)
    .maybeSingle();
  if (!schedule) return NextResponse.json({ error: "not found" }, { status: 404 });
  const bs = schedule.batch_semesters as unknown as { batch_id: string; semesters: { number: number } | null; batches: { intake_label: string; programs: { code: string; name: string } | null } | null } | null;

  const { data: regs } = await admin
    .from("exam_registrations")
    .select("id, exam_id, hall_ticket_no, exams!inner(id, exam_schedule_id, starts_at, ends_at, duration_minutes, subjects(code, name))")
    .eq("student_id", user.id)
    .eq("exams.exam_schedule_id", examScheduleId);
  if (!regs?.length) return NextResponse.json({ error: "You are not registered for this examination" }, { status: 404 });

  const { data: enrolment } = await admin.from("enrolments").select("enrolment_id").eq("student_id", user.id).eq("batch_id", bs?.batch_id ?? "").maybeSingle();
  const hallTicketNo = regs[0]!.hall_ticket_no;
  const exams = regs
    .map((r) => r.exams as unknown as { starts_at: string; ends_at: string; duration_minutes: number; subjects: { code: string; name: string } | null })
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map((e) => ({ subject: e.subjects?.name ?? "Subject", code: e.subjects?.code ?? "", date: fmtDate(e.starts_at), time: `${fmtTime(e.starts_at)} - ${fmtTime(e.ends_at)}`, duration: `${e.duration_minutes} min`, mode: "Online, AI-proctored" }));

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const input: HallTicketInput = {
    hallTicketNo,
    studentName: user.full_name,
    enrolmentId: enrolment?.enrolment_id ?? "—",
    program: `${bs?.batches?.programs?.name ?? ""} (${bs?.batches?.programs?.code ?? ""})`,
    batch: bs?.batches?.intake_label ?? "",
    semester: bs?.semesters?.number ?? undefined,
    exams,
    photoUrl: user.photo_url ?? undefined,
    instructions: INSTRUCTIONS,
    qrToken: hallTicketNo,
    verifyUrl: appUrl ? `${appUrl}/student/exams?ht=${encodeURIComponent(hallTicketNo)}` : undefined,
  };
  let bytes: Uint8Array;
  try {
    bytes = await pdf.hallTicket(input);
  } catch {
    bytes = await fallbackPdf(input);
  }

  // Keep a copy in the private certificates bucket and remember the path on the registrations.
  const path = `${user.id}/hall-ticket-${examScheduleId}.pdf`;
  try {
    await admin.storage.from("certificates").upload(path, bytes, { contentType: "application/pdf", upsert: true });
    await admin.from("exam_registrations").update({ hall_ticket_pdf_ref: `certificates/${path}` }).in("id", regs.map((r) => r.id));
  } catch {
    /* storage copy is optional for the download itself */
  }
  await logActivity("exam.hall_ticket", "exam_schedule", examScheduleId, { hall_ticket_no: hallTicketNo });
  return new NextResponse(Buffer.from(bytes), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="hall-ticket-${hallTicketNo.replace(/\//g, "-")}.pdf"` },
  });
}
