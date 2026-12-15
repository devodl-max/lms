import { A4, COLORS, MARGIN, createDoc, drawFooter, drawHeader, drawKeyValues, drawTable, embedQr, fmtDate, inr, paragraph, text } from "./layout";
import type { ReceiptInput } from "./types";

function amountInWords(n: number): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number) => (x < 20 ? ones[x]! : `${tens[Math.floor(x / 10)]}${x % 10 ? " " + ones[x % 10] : ""}`);
  const three = (x: number) => (x >= 100 ? `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? " " + two(x % 100) : ""}` : two(x));
  const whole = Math.floor(Math.abs(n));
  if (whole === 0) return "Zero Rupees Only";
  const parts: string[] = [];
  const crore = Math.floor(whole / 1e7);
  const lakh = Math.floor((whole % 1e7) / 1e5);
  const thousand = Math.floor((whole % 1e5) / 1e3);
  const rest = whole % 1000;
  if (crore) parts.push(`${two(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (rest) parts.push(three(rest));
  const paise = Math.round((Math.abs(n) - whole) * 100);
  return `${parts.join(" ")} Rupees${paise ? ` and ${two(paise)} Paise` : ""} Only`;
}

export async function receipt(input: ReceiptInput): Promise<Uint8Array> {
  const d = await createDoc({ title: `Fee Receipt ${input.receiptNo}`, subject: "Fee receipt" });
  const { doc, fonts } = d;
  const page = doc.addPage(A4);
  const W = page.getWidth();
  const contentW = W - MARGIN * 2;

  let y = await drawHeader(d, page, { logoPng: input.logoPng, docTitle: "Fee Receipt" });
  y -= 30;

  text(page, `Receipt No. ${input.receiptNo}`, MARGIN, y, { font: fonts.sansBold, size: 12, color: COLORS.maroon });
  text(page, `Date: ${fmtDate(input.paidAt, true)}`, MARGIN, y, { font: fonts.sans, size: 10, width: contentW, align: "right" });
  y -= 26;

  y = drawKeyValues(
    d,
    page,
    [
      ["Received from", input.studentName],
      ["Enrolment ID", input.enrolmentId ?? "Applicant"],
      ["Programme", input.program],
      ["Payment mode", `Online (${input.gateway})`],
      ["Transaction ID", input.paymentId],
      ["Order / Invoice", [input.orderId, input.invoiceNo].filter(Boolean).join(" / ") || "-"],
    ],
    MARGIN,
    y,
    contentW,
    { cols: 2 },
  );
  y -= 12;

  const rows = input.items.map((it, i) => [String(i + 1), it.label, inr(it.amount)]);
  y = drawTable(d, page, {
    x: MARGIN,
    y,
    width: contentW,
    columns: [
      { header: "#", width: 0.07, align: "center" },
      { header: "Particulars", width: 0.63 },
      { header: "Amount", width: 0.3, align: "right" },
    ],
    rows,
    fontSize: 9.5,
  });

  // Total bar
  const totalH = 26;
  page.drawRectangle({ x: MARGIN, y: y - totalH, width: contentW, height: totalH, color: COLORS.paleGold, borderColor: COLORS.gold, borderWidth: 1 });
  text(page, "TOTAL PAID", MARGIN + 8, y - totalH + 8, { font: fonts.sansBold, size: 10, color: COLORS.maroon });
  text(page, inr(input.total), MARGIN, y - totalH + 8, { font: fonts.sansBold, size: 12, color: COLORS.maroon, width: contentW - 8, align: "right" });
  y -= totalH + 14;
  y = paragraph(page, `Amount in words: ${amountInWords(input.total)}`, MARGIN, y, { font: fonts.sansItalic, size: 9, maxWidth: contentW, color: COLORS.muted });
  y -= 6;

  // PAID stamp
  const stampW = 110;
  const sx = W - MARGIN - stampW;
  page.drawRectangle({ x: sx, y: y - 34, width: stampW, height: 30, borderColor: COLORS.green, borderWidth: 2, opacity: 0.9 });
  text(page, "PAID", sx, y - 25, { font: fonts.sansBold, size: 16, color: COLORS.green, width: stampW, align: "center" });

  // QR encodes the receipt/payment ids so the office can look it up.
  const qr = await embedQr(doc, `SSU-RECEIPT|${input.receiptNo}|${input.paymentId}|${input.total}`, 200);
  page.drawImage(qr, { x: MARGIN, y: y - 80, width: 76, height: 76 });
  text(page, "Scan to verify", MARGIN, y - 90, { font: fonts.sans, size: 7, color: COLORS.muted, width: 76, align: "center" });

  y -= 120;
  paragraph(
    page,
    "This is a computer-generated receipt and does not require a signature. Fees once paid are refundable only as per the University refund policy (UGC ODL Regulations, 2020). Please retain this receipt for your records.",
    MARGIN,
    y,
    { font: fonts.sans, size: 8, color: COLORS.muted, maxWidth: contentW },
  );

  drawFooter(d, page, `Receipt ${input.receiptNo}`);
  return doc.save();
}
