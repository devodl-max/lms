import { BRAND, COLORS, createDoc, drawCertificateBorder, drawLogoPlaceholder, drawQrBlock, drawWatermark, embedQr, fmtDate, paragraph, signatureLine, text, tryEmbedPng, brandTagline, brandLogo, tryEmbedBuilding } from "./layout";
import type { CertificateInput } from "./types";

export function divisionFor(cgpa: number): string {
  if (cgpa >= 8.5) return "First Class with Distinction";
  if (cgpa >= 6.5) return "First Class";
  if (cgpa >= 5.5) return "Second Class";
  return "Pass Class";
}

export async function certificate(input: CertificateInput): Promise<Uint8Array> {
  const isDegree = input.type === "degree";
  const d = await createDoc({ title: `${isDegree ? "Degree" : "Provisional"} Certificate - ${input.studentName}`, subject: "Certificate" });
  const { doc, fonts } = d;
  // Landscape A4
  const page = doc.addPage([841.89, 595.28]);
  const W = page.getWidth();
  const H = page.getHeight();
  const M = 54;
  const contentW = W - M * 2;

  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: COLORS.cream });
  drawWatermark(page, fonts, "SRI SRI UNIVERSITY");
  drawCertificateBorder(page);

  // Top band (thin maroon) + gold rule
  page.drawRectangle({ x: 24, y: H - 24 - 14, width: W - 48, height: 14, color: COLORS.maroon });
  page.drawRectangle({ x: 24, y: H - 24 - 16, width: W - 48, height: 2, color: COLORS.gold });

  // Logo
  const logo = await tryEmbedPng(doc, brandLogo(input.logoPng));
  // Faint iconic-building watermark behind the certificate text.
  const building = await tryEmbedBuilding(doc);
  if (building) { const s = Math.min(W, H) * 0.55; page.drawImage(building, { x: W / 2 - s / 2, y: H / 2 - s / 2 - 20, width: s, height: s, opacity: 0.07 }); }
  const logoSize = 64;
  const ly = H - 56 - logoSize;
  if (logo) {
    const dims = logo.scaleToFit(logoSize, logoSize);
    page.drawImage(logo, { x: W / 2 - dims.width / 2, y: ly + (logoSize - dims.height) / 2, width: dims.width, height: dims.height });
  } else {
    drawLogoPlaceholder(page, fonts, W / 2, ly + logoSize / 2, logoSize / 2);
  }

  let y = ly - 22;
  text(page, BRAND.university, M, y, { font: fonts.serifBold, size: 26, color: COLORS.maroon, width: contentW, align: "center" });
  y -= 16;
  text(page, BRAND.centre, M, y, { font: fonts.sans, size: 10, color: COLORS.ink, width: contentW, align: "center" });
  y -= 14;
  if (brandTagline()) text(page, brandTagline(), M, y, { font: fonts.serifItalic, size: 10, color: COLORS.gold, width: contentW, align: "center" });
  y -= 10;
  page.drawLine({ start: { x: W / 2 - 120, y }, end: { x: W / 2 + 120, y }, thickness: 1, color: COLORS.gold });
  y -= 30;

  text(page, isDegree ? "DEGREE CERTIFICATE" : "PROVISIONAL CERTIFICATE", M, y, { font: fonts.serifBold, size: 20, color: COLORS.maroon, width: contentW, align: "center" });
  y -= 30;

  const division = input.division ?? divisionFor(input.cgpa);
  const intro = isDegree ? "This is to certify that" : "This is to certify that";
  text(page, intro, M, y, { font: fonts.serif, size: 12, width: contentW, align: "center" });
  y -= 30;
  text(page, input.studentName, M, y, { font: fonts.serifBold, size: 24, color: COLORS.ink, width: contentW, align: "center" });
  const nameW = Math.min(contentW, fonts.serifBold.widthOfTextAtSize(input.studentName, 24) + 40);
  page.drawLine({ start: { x: W / 2 - nameW / 2, y: y - 6 }, end: { x: W / 2 + nameW / 2, y: y - 6 }, thickness: 0.8, color: COLORS.gold });
  y -= 24;
  text(page, `Enrolment No. ${input.enrolmentId}  ·  Batch ${input.batch}`, M, y, { font: fonts.sans, size: 9.5, color: COLORS.muted, width: contentW, align: "center" });
  y -= 28;

  const body = isDegree
    ? `has been admitted to the degree of ${input.program}, having fulfilled all the requirements prescribed by the University under the Open and Distance Learning mode, and has been placed in ${division} with a Cumulative Grade Point Average of ${input.cgpa.toFixed(2)}.`
    : `has successfully completed the programme ${input.program} through the Open and Distance Learning mode of this University and has been placed in ${division} with a Cumulative Grade Point Average of ${input.cgpa.toFixed(2)}. This provisional certificate is issued pending the award of the degree at the next convocation.`;
  y = paragraph(page, body, M + 40, y, { font: fonts.serif, size: 12.5, maxWidth: contentW - 80, leading: 19, align: "center" });
  y -= 6;
  text(page, `Given under the seal of the University on ${fmtDate(input.issuedAt)}.`, M, y, { font: fonts.serifItalic, size: 11, width: contentW, align: "center" });

  // Signatures
  const sigY = 96;
  signatureLine(page, fonts, M + 20, sigY, 170, "Registrar", input.registrarName);
  signatureLine(page, fonts, W - M - 190, sigY, 170, "Vice-Chancellor", input.viceChancellorName);

  // Seal placeholder (centre bottom)
  page.drawCircle({ x: W / 2, y: sigY + 10, size: 30, borderColor: COLORS.maroon, borderWidth: 1.2, opacity: 0.8 });
  page.drawCircle({ x: W / 2, y: sigY + 10, size: 24, borderColor: COLORS.gold, borderWidth: 0.8 });
  text(page, "SEAL", W / 2 - 30, sigY + 6, { font: fonts.sansBold, size: 8, color: COLORS.maroon, width: 60, align: "center" });

  // QR + serial
  const qr = await embedQr(doc, input.verifyUrl, 260);
  const qrSize = 72;
  drawQrBlock(page, fonts, qr, W - M - qrSize - 6, H - 60 - qrSize - 50, qrSize, "Scan to verify");
  text(page, `Serial ${input.serialNo ?? input.qrToken.slice(0, 12).toUpperCase()}`, M + 6, H - 56, { font: fonts.sans, size: 7.5, color: COLORS.muted });
  text(page, `Verify at ${input.verifyUrl.replace(/^https?:\/\//, "")}`, M, 40, { font: fonts.sans, size: 7.5, color: COLORS.muted, width: contentW, align: "center" });
  text(page, `Token ${input.qrToken}`, M, 30, { font: fonts.sans, size: 6.5, color: COLORS.muted, width: contentW, align: "center" });

  return doc.save();
}
