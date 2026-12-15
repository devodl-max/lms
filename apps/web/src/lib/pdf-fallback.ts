import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getBranding } from "@/lib/branding";

const MAROON = rgb(0.604, 0.231, 0.18);
const GOLD = rgb(0.851, 0.604, 0.243);

/**
 * Minimal branded one-page PDF used when `@ssu/pdf` is not available yet.
 * Renders a title, a key/value table and a footer line. Returns raw bytes.
 */
export async function simplePdf(title: string, subtitle: string, rows: [string, string][], footer = "Sri Sri University · Centre for Distance & Online Education · Cuttack, Odisha") {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // header band
  page.drawRectangle({ x: 0, y: 760, width: 595, height: 82, color: MAROON });
  page.drawRectangle({ x: 0, y: 757, width: 595, height: 3, color: GOLD });
  try {
    const logoBytes = await fs.readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public", "brand", "ssu-logo.png"));
    const logo = await doc.embedPng(logoBytes);
    page.drawImage(logo, { x: 40, y: 772, width: 58, height: 58 });
  } catch {
    /* logo optional */
  }
  page.drawText("Sri Sri University", { x: 110, y: 805, size: 18, font: bold, color: rgb(1, 1, 1) });
  page.drawText(`Online & Distance Learning  ·  ${(await getBranding()).tagline}`, { x: 110, y: 786, size: 10, font, color: GOLD });
  page.drawText(title, { x: 40, y: 715, size: 20, font: bold, color: MAROON });
  page.drawText(subtitle, { x: 40, y: 697, size: 10, font, color: rgb(0.35, 0.3, 0.28) });
  let y = 660;
  for (const [k, v] of rows) {
    page.drawRectangle({ x: 40, y: y - 6, width: 515, height: 24, color: rgb(0.98, 0.96, 0.92), borderColor: rgb(0.9, 0.86, 0.8), borderWidth: 0.5 });
    page.drawText(k, { x: 48, y, size: 10, font: bold, color: rgb(0.2, 0.15, 0.12) });
    page.drawText(String(v).slice(0, 80), { x: 230, y, size: 10, font, color: rgb(0.1, 0.1, 0.1) });
    y -= 28;
    if (y < 90) break;
  }
  page.drawText(footer, { x: 40, y: 50, size: 8, font, color: rgb(0.45, 0.4, 0.38) });
  page.drawText("This is a system-generated document. Verify at " + (process.env.NEXT_PUBLIC_APP_URL ?? "") + "/verify", { x: 40, y: 38, size: 8, font, color: rgb(0.45, 0.4, 0.38) });
  return doc.save();
}
