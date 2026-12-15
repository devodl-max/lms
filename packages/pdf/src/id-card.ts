import { BRAND, COLORS, createDoc, drawLogoPlaceholder, drawPhotoBox, embedQr, fitText, fmtDate, paragraph, text, tryEmbedPhoto, tryEmbedPng, brandTagline, brandLogo, tryEmbedBuilding } from "./layout";
import type { IdCardInput } from "./types";

/** CR80 card: 85.6 x 54 mm = 242.6 x 153 pt, rendered at 2x for crisp printing (485 x 306 pt). */
const CARD_W = 485.2;
const CARD_H = 306;

export async function idCard(input: IdCardInput): Promise<Uint8Array> {
  const d = await createDoc({ title: `ID Card ${input.enrolmentId}`, subject: "Student identity card" });
  const { doc, fonts } = d;

  /* ---------------- Front ---------------- */
  const front = doc.addPage([CARD_W, CARD_H]);
  front.drawRectangle({ x: 0, y: 0, width: CARD_W, height: CARD_H, color: COLORS.white });
  const bandH = 78;
  front.drawRectangle({ x: 0, y: CARD_H - bandH, width: CARD_W, height: bandH, color: COLORS.maroon });
  front.drawRectangle({ x: 0, y: CARD_H - bandH - 5, width: CARD_W, height: 5, color: COLORS.gold });

  const logo = await tryEmbedPng(doc, brandLogo(input.logoPng));
  const logoSize = 54;
  if (logo) {
    const dims = logo.scaleToFit(logoSize, logoSize);
    front.drawImage(logo, { x: 16 + (logoSize - dims.width) / 2, y: CARD_H - bandH + 12 + (logoSize - dims.height) / 2, width: dims.width, height: dims.height });
  } else {
    drawLogoPlaceholder(front, fonts, 16 + logoSize / 2, CARD_H - bandH + 12 + logoSize / 2, logoSize / 2);
  }
  text(front, BRAND.university, 84, CARD_H - 32, { font: fonts.serifBold, size: 19, color: COLORS.white });
  text(front, BRAND.centre, 84, CARD_H - 47, { font: fonts.sans, size: 7.5, color: COLORS.white });
  if (brandTagline()) text(front, brandTagline(), 84, CARD_H - 62, { font: fonts.serifItalic, size: 8, color: COLORS.gold });
  const building = await tryEmbedBuilding(doc);
  if (building) { const bs = bandH - 18; front.drawImage(building, { x: CARD_W - 14 - bs, y: CARD_H - bandH + 9, width: bs, height: bs }); front.drawRectangle({ x: CARD_W - 14 - bs, y: CARD_H - bandH + 9, width: bs, height: bs, borderColor: COLORS.gold, borderWidth: 1 }); }
  else text(front, "STUDENT", 0, CARD_H - 70, { font: fonts.sansBold, size: 9, color: COLORS.gold, width: CARD_W - 16, align: "right" });

  // Photo
  const photo = await tryEmbedPhoto(doc, input.photoUrl);
  const pw = 100;
  const ph = 124;
  drawPhotoBox(front, fonts, photo, 18, 42, pw, ph);

  // Details
  const dx = 18 + pw + 16;
  const dw = CARD_W - dx - 90;
  let y = CARD_H - bandH - 26;
  text(front, fitText(input.studentName, fonts.sansBold, 15, dw), dx, y, { font: fonts.sansBold, size: 15, color: COLORS.maroon });
  y -= 18;
  const rows: Array<[string, string]> = [
    ["Enrolment ID", input.enrolmentId],
    ["Programme", input.program],
    ["Batch", input.batch],
    ["Mobile", input.mobile],
    ["Blood group", input.bloodGroup ?? "-"],
    ["Valid till", fmtDate(input.validTill)],
  ];
  for (const [k, v] of rows) {
    text(front, k.toUpperCase(), dx, y, { font: fonts.sans, size: 6.5, color: COLORS.muted });
    text(front, fitText(v, fonts.sansBold, 9, dw - 70), dx + 70, y, { font: fonts.sansBold, size: 9 });
    y -= 15;
  }

  // QR on the right
  const qrData = input.verifyUrl ?? `SSU-ID|${input.enrolmentId}|${input.validTill}`;
  const qr = await embedQr(doc, qrData, 200);
  const qs = 68;
  front.drawImage(qr, { x: CARD_W - qs - 14, y: 44, width: qs, height: qs });
  text(front, "Scan to verify", CARD_W - qs - 14, 36, { font: fonts.sans, size: 5.5, color: COLORS.muted, width: qs, align: "center" });

  // Bottom strip
  front.drawRectangle({ x: 0, y: 0, width: CARD_W, height: 20, color: COLORS.maroon });
  text(front, "Open & Distance Learning  ·  UGC-DEB recognised", 0, 7, { font: fonts.sans, size: 6.5, color: COLORS.white, width: CARD_W, align: "center" });

  /* ---------------- Back ---------------- */
  const back = doc.addPage([CARD_W, CARD_H]);
  back.drawRectangle({ x: 0, y: 0, width: CARD_W, height: CARD_H, color: COLORS.cream });
  back.drawRectangle({ x: 0, y: CARD_H - 26, width: CARD_W, height: 26, color: COLORS.maroon });
  back.drawRectangle({ x: 0, y: CARD_H - 29, width: CARD_W, height: 3, color: COLORS.gold });
  text(back, "TERMS OF USE", 0, CARD_H - 18, { font: fonts.sansBold, size: 9, color: COLORS.white, width: CARD_W, align: "center" });

  const terms = [
    "This card is the property of Sri Sri University and must be produced on demand at examination centres, study centres and the campus.",
    "It is non-transferable. Loss must be reported immediately to the Centre for Distance and Online Education; a duplicate is issued on payment of the prescribed fee.",
    "Validity is tied to the current enrolment status; the card is void on completion, withdrawal or cancellation of admission.",
    "If found, please return to: Sri Sri University, Ward No. 3, Sandhapur, Godisahi, Cuttack, Odisha 754006.",
  ];
  let by = CARD_H - 48;
  for (const [i, t] of terms.entries()) {
    by = paragraph(back, `${i + 1}. ${t}`, 20, by, { font: fonts.sans, size: 7.5, maxWidth: CARD_W - 40, leading: 10 });
    by -= 3;
  }
  text(back, "Emergency contact", 20, 58, { font: fonts.sans, size: 6.5, color: COLORS.muted });
  text(back, input.emergencyContact ?? "-", 20, 47, { font: fonts.sansBold, size: 9 });
  text(back, "Student email", CARD_W / 2, 58, { font: fonts.sans, size: 6.5, color: COLORS.muted });
  text(back, fitText(input.email ?? "-", fonts.sansBold, 9, CARD_W / 2 - 30), CARD_W / 2, 47, { font: fonts.sansBold, size: 9 });

  back.drawLine({ start: { x: CARD_W - 150, y: 30 }, end: { x: CARD_W - 20, y: 30 }, thickness: 0.7, color: COLORS.ink });
  text(back, "Authorised signatory", CARD_W - 150, 21, { font: fonts.sans, size: 6.5, color: COLORS.muted, width: 130, align: "center" });
  text(back, `Helpline: 1800-XXX-XXXX  ·  ${BRAND.website}`, 20, 22, { font: fonts.sans, size: 6.5, color: COLORS.muted });

  return doc.save();
}
