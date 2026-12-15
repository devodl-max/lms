import { A4, COLORS, MARGIN, createDoc, drawFooter, drawHeader, drawKeyValues, drawQrBlock, drawTable, drawWatermark, embedQr, fitText, fmtDate, paragraph, signatureLine, text } from "./layout";
import type { MarksheetInput } from "./types";

export async function marksheet(input: MarksheetInput): Promise<Uint8Array> {
  const d = await createDoc({ title: `Grade Card ${input.enrolmentId} Sem ${input.semester}`, subject: "Semester grade card" });
  const { doc, fonts } = d;
  const page = doc.addPage(A4);
  const W = page.getWidth();
  const contentW = W - MARGIN * 2;

  drawWatermark(page, fonts, "SRI SRI UNIVERSITY");
  let y = await drawHeader(d, page, { logoPng: input.logoPng, docTitle: "Grade Card" });
  y -= 26;

  text(page, `STATEMENT OF MARKS AND GRADES - SEMESTER ${input.semester}`, MARGIN, y, { font: fonts.serifBold, size: 13, color: COLORS.maroon, width: contentW, align: "center" });
  y -= 14;
  if (input.serialNo) text(page, `Serial No. ${input.serialNo}`, MARGIN, y, { font: fonts.sans, size: 8.5, color: COLORS.muted, width: contentW, align: "center" });
  y -= 22;

  y = drawKeyValues(
    d,
    page,
    [
      ["Name of student", input.studentName],
      ["Enrolment ID", input.enrolmentId],
      ["Programme", input.program],
      ["Batch", input.batch],
    ],
    MARGIN,
    y,
    contentW,
    { cols: 2 },
  );
  y -= 10;

  const rows = input.rows.map((r) => [r.code, r.subject, String(r.credits), String(r.internal), String(r.external), String(r.total), r.grade, r.points.toFixed(1)]);
  y = drawTable(d, page, {
    x: MARGIN,
    y,
    width: contentW,
    columns: [
      { header: "Code", width: 0.12 },
      { header: "Subject", width: 0.38 },
      { header: "Cr.", width: 0.07, align: "center" },
      { header: "Int.", width: 0.08, align: "center" },
      { header: "Ext.", width: 0.08, align: "center" },
      { header: "Total", width: 0.09, align: "center" },
      { header: "Grade", width: 0.09, align: "center" },
      { header: "GP", width: 0.09, align: "center" },
    ],
    rows,
    fontSize: 8.5,
    rowColor: (row) => (String(row[6]).toUpperCase() === "F" || String(row[6]).toUpperCase() === "AB" ? COLORS.red : undefined),
  });

  const totalCredits = input.rows.reduce((s, r) => s + r.credits, 0);
  const earned = input.rows.reduce((s, r) => s + (r.grade.toUpperCase() === "F" || r.grade.toUpperCase() === "AB" ? 0 : r.credits), 0);
  const totalMarks = input.rows.reduce((s, r) => s + r.total, 0);
  y -= 14;

  // Summary tiles
  const tiles: Array<[string, string]> = [
    ["Credits registered", String(totalCredits)],
    ["Credits earned", String(earned)],
    ["Total marks", String(totalMarks)],
    ["SGPA", input.sgpa.toFixed(2)],
    ["CGPA", input.cgpa != null ? input.cgpa.toFixed(2) : "-"],
    ["Result", input.result],
  ];
  const tileW = (contentW - 5 * 6) / 6;
  tiles.forEach(([k, v], i) => {
    const tx = MARGIN + i * (tileW + 6);
    const isResult = k === "Result";
    const pass = /pass|promot|qualif/i.test(v);
    page.drawRectangle({ x: tx, y: y - 40, width: tileW, height: 40, color: isResult ? (pass ? COLORS.green : COLORS.red) : COLORS.paleGold, borderColor: COLORS.gold, borderWidth: 0.8 });
    text(page, k.toUpperCase(), tx, y - 13, { font: fonts.sans, size: 6.5, color: isResult ? COLORS.white : COLORS.muted, width: tileW, align: "center" });
    let vSize = 12;
    while (vSize > 7 && fonts.sansBold.widthOfTextAtSize(v, vSize) > tileW - 8) vSize -= 0.5;
    text(page, fitText(v, fonts.sansBold, vSize, tileW - 8), tx, y - 31, { font: fonts.sansBold, size: vSize, color: isResult ? COLORS.white : COLORS.maroon, width: tileW, align: "center" });
  });
  y -= 56;

  // Grading scale
  text(page, "GRADING SCALE (10-point, as per UGC guidelines)", MARGIN, y, { font: fonts.sansBold, size: 8, color: COLORS.maroon });
  y -= 11;
  y = paragraph(
    page,
    "O (Outstanding) 10 | A+ (Excellent) 9 | A (Very Good) 8 | B+ (Good) 7 | B (Above Average) 6 | C (Average) 5 | P (Pass) 4 | F (Fail) 0 | AB (Absent) 0. SGPA = sum(Ci x Gi) / sum(Ci). CGPA is cumulative across semesters completed.",
    MARGIN,
    y,
    { font: fonts.sans, size: 7.5, color: COLORS.muted, maxWidth: contentW - 110, leading: 10 },
  );

  // QR + signatures
  const qr = await embedQr(doc, input.verifyUrl, 240);
  const qrSize = 80;
  drawQrBlock(page, fonts, qr, W - MARGIN - qrSize, 120, qrSize, "Scan to verify");

  text(page, `Issued on ${fmtDate(input.issuedAt)}`, MARGIN, 128, { font: fonts.sans, size: 8.5 });
  text(page, fitText(`Verify at ${input.verifyUrl.replace(/^https?:\/\//, "")}  ·  Token ${input.qrToken}`, fonts.sans, 7, contentW - qrSize - 30), MARGIN, 116, { font: fonts.sans, size: 7, color: COLORS.muted });
  signatureLine(page, fonts, MARGIN, 72, 150, "Controller of Examinations");
  signatureLine(page, fonts, MARGIN + 190, 72, 150, "Registrar", input.registrarName);

  drawFooter(d, page, "Grade card - verify authenticity via QR");
  return doc.save();
}
