import { A4, COLORS, MARGIN, createDoc, drawFooter, drawHeader, drawKeyValues, drawPhotoBox, drawQrBlock, drawTable, embedQr, fmtDate, paragraph, signatureLine, text, tryEmbedPhoto } from "./layout";
import type { HallTicketInput } from "./types";

export async function hallTicket(input: HallTicketInput): Promise<Uint8Array> {
  const d = await createDoc({ title: `Hall Ticket ${input.hallTicketNo}`, subject: "Examination hall ticket" });
  const { doc, fonts } = d;
  const page = doc.addPage(A4);
  const W = page.getWidth();
  const contentW = W - MARGIN * 2;

  let y = await drawHeader(d, page, { logoPng: input.logoPng, docTitle: "Hall Ticket" });
  y -= 26;

  text(page, "TERM-END EXAMINATION ADMIT CARD", MARGIN, y, { font: fonts.serifBold, size: 14, color: COLORS.maroon, width: contentW, align: "center" });
  y -= 18;
  text(page, `Hall Ticket No. ${input.hallTicketNo}`, MARGIN, y, { font: fonts.sansBold, size: 10.5, width: contentW, align: "center" });
  y -= 24;

  // Photo on the right, details on the left.
  const photoW = 90;
  const photoH = 112;
  const photo = await tryEmbedPhoto(doc, input.photoUrl);
  drawPhotoBox(page, fonts, photo, W - MARGIN - photoW, y - photoH + 10, photoW, photoH, "CANDIDATE PHOTO");

  const detailsW = contentW - photoW - 20;
  const afterDetails = drawKeyValues(
    d,
    page,
    [
      ["Candidate name", input.studentName],
      ["Enrolment ID", input.enrolmentId],
      ["Programme", input.program],
      ["Batch", input.batch],
      ["Semester", input.semester != null ? String(input.semester) : "-"],
      ["Mode", "Online proctored"],
    ],
    MARGIN,
    y,
    detailsW,
    { cols: 2 },
  );
  y = Math.min(afterDetails, y - photoH + 10) - 16;

  // Exam schedule
  const rows = input.exams.map((e) => [e.code ? `${e.code} - ${e.subject}` : e.subject, fmtDate(e.date), e.time, e.duration, e.mode ?? "Online"]);
  y = drawTable(d, page, {
    x: MARGIN,
    y,
    width: contentW,
    columns: [
      { header: "Subject", width: 0.42 },
      { header: "Date", width: 0.17, align: "center" },
      { header: "Time", width: 0.17, align: "center" },
      { header: "Duration", width: 0.12, align: "center" },
      { header: "Mode", width: 0.12, align: "center" },
    ],
    rows,
    fontSize: 9,
  });
  y -= 18;

  // Instructions
  text(page, "INSTRUCTIONS TO CANDIDATES", MARGIN, y, { font: fonts.sansBold, size: 9.5, color: COLORS.maroon });
  y -= 14;
  const qrSize = 84;
  const instrW = contentW - qrSize - 30;
  for (const [i, line] of input.instructions.entries()) {
    y = paragraph(page, `${i + 1}. ${line}`, MARGIN, y, { font: fonts.sans, size: 8.5, maxWidth: instrW, leading: 11 });
    y -= 2;
    if (y < 120) break;
  }

  // QR: token when provided, else the hall ticket number.
  const qrData = input.verifyUrl ? input.verifyUrl : `SSU-HALLTICKET|${input.hallTicketNo}|${input.enrolmentId}`;
  const qr = await embedQr(doc, qrData, 240);
  drawQrBlock(page, fonts, qr, W - MARGIN - qrSize, 150, qrSize, "Scan at identity check");

  signatureLine(page, fonts, MARGIN, 70, 140, "Candidate's signature");
  signatureLine(page, fonts, W / 2 - 70, 70, 140, "Invigilator");
  signatureLine(page, fonts, W - MARGIN - 140, 70, 140, "Controller of Examinations");

  drawFooter(d, page, `Hall Ticket ${input.hallTicketNo}`);
  return doc.save();
}
