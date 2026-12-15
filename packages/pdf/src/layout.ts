import { PDFDocument, PDFFont, PDFImage, PDFPage, PageSizes, StandardFonts, degrees, rgb } from "pdf-lib";
import QRCode from "qrcode";

/* ------------------------------------------------------------------ */
/* Brand constants                                                     */
/* ------------------------------------------------------------------ */

export const BRAND = {
  university: "Sri Sri University",
  centre: "Centre for Distance and Online Education, Cuttack, Odisha",
  website: "online.srisriuniversity.edu.in",
  // Palette derived from the iconic SSU building: terracotta tiers + lamp-lit amber.
  maroonHex: "#9A3B2E",
  goldHex: "#D99A3E",
} as const;

/* ------------------------------------------------------------------ */
/* Runtime branding (set by the app from platform settings)            */
/* ------------------------------------------------------------------ */

export interface BrandingConfig {
  /** University tagline, read from platform_settings.tagline by the app. Empty = not drawn. */
  tagline?: string;
  /** Default logo (PNG) used when a generator is not given one. */
  logoPng?: Uint8Array;
  /** Iconic SSU building image (JPEG) drawn in document headers and as a certificate watermark. */
  buildingJpg?: Uint8Array;
}

let branding: BrandingConfig = {};

/** Configure tagline, logo and building image for all subsequent documents in this process. */
export function configureBranding(b: BrandingConfig) {
  branding = { ...branding, ...b };
}
export function brandTagline(): string {
  return branding.tagline?.trim() ?? "";
}
export function brandLogo(explicit?: Uint8Array): Uint8Array | undefined {
  return explicit ?? branding.logoPng;
}
export async function tryEmbedBuilding(doc: PDFDocument): Promise<PDFImage | undefined> {
  if (!branding.buildingJpg?.length) return undefined;
  try { return await doc.embedJpg(branding.buildingJpg); } catch { return undefined; }
}

export function hexToRgb(hex: string) {
  const h = hex.replace("#", "");
  return rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
}

export const COLORS = {
  maroon: hexToRgb(BRAND.maroonHex),
  gold: hexToRgb(BRAND.goldHex),
  cream: rgb(0.99, 0.97, 0.93),
  ink: rgb(0.13, 0.12, 0.11),
  muted: rgb(0.42, 0.4, 0.38),
  line: rgb(0.82, 0.8, 0.76),
  white: rgb(1, 1, 1),
  green: rgb(0.1, 0.5, 0.25),
  red: rgb(0.7, 0.12, 0.1),
  paleGold: rgb(0.98, 0.95, 0.85),
};

export const A4 = PageSizes.A4; // [595.28, 841.89]
export const MARGIN = 42;

/* ------------------------------------------------------------------ */
/* Document + fonts                                                    */
/* ------------------------------------------------------------------ */

export interface Fonts {
  sans: PDFFont;
  sansBold: PDFFont;
  sansItalic: PDFFont;
  serif: PDFFont;
  serifBold: PDFFont;
  serifItalic: PDFFont;
}

export interface Doc {
  doc: PDFDocument;
  fonts: Fonts;
}

export async function createDoc(meta: { title: string; subject?: string }): Promise<Doc> {
  const doc = await PDFDocument.create();
  doc.setTitle(meta.title);
  if (meta.subject) doc.setSubject(meta.subject);
  doc.setAuthor(`${BRAND.university} - ${BRAND.centre}`);
  doc.setCreator("SSU ODL LMS (@ssu/pdf)");
  doc.setProducer("pdf-lib");
  doc.setCreationDate(new Date());
  const [sans, sansBold, sansItalic, serif, serifBold, serifItalic] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
    doc.embedFont(StandardFonts.HelveticaOblique),
    doc.embedFont(StandardFonts.TimesRoman),
    doc.embedFont(StandardFonts.TimesRomanBold),
    doc.embedFont(StandardFonts.TimesRomanItalic),
  ]);
  return { doc, fonts: { sans, sansBold, sansItalic, serif, serifBold, serifItalic } };
}

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */

/** Standard fonts only cover WinAnsi; swap anything else for "?" so drawText never throws. */
export function safe(input: unknown): string {
  const s = input === undefined || input === null ? "" : String(input);
  return s
    .replace(/₹/g, "Rs.") // rupee sign
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "?");
}

export function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of safe(text).split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
      else {
        if (line) out.push(line);
        // Hard-break words longer than the line.
        let chunk = w;
        while (font.widthOfTextAtSize(chunk, size) > maxWidth && chunk.length > 1) {
          let cut = chunk.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(chunk.slice(0, cut), size) > maxWidth) cut--;
          out.push(chunk.slice(0, cut));
          chunk = chunk.slice(cut);
        }
        line = chunk;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export function fitText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  let s = safe(text);
  if (font.widthOfTextAtSize(s, size) <= maxWidth) return s;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}...`, size) > maxWidth) s = s.slice(0, -1);
  return `${s}...`;
}

export interface TextOpts {
  font: PDFFont;
  size: number;
  color?: ReturnType<typeof rgb>;
  align?: "left" | "center" | "right";
  /** Width of the box used for center/right alignment (defaults to page width minus x). */
  width?: number;
}

export function text(page: PDFPage, str: string, x: number, y: number, o: TextOpts): number {
  const s = safe(str);
  const w = o.font.widthOfTextAtSize(s, o.size);
  const box = o.width ?? page.getWidth() - x;
  let dx = x;
  if (o.align === "center") dx = x + (box - w) / 2;
  else if (o.align === "right") dx = x + box - w;
  page.drawText(s, { x: dx, y, size: o.size, font: o.font, color: o.color ?? COLORS.ink });
  return w;
}

/** Draws wrapped lines top-down starting at y; returns the y below the last line. */
export function paragraph(page: PDFPage, str: string, x: number, y: number, o: TextOpts & { maxWidth: number; leading?: number }): number {
  const lines = wrapText(str, o.font, o.size, o.maxWidth);
  const leading = o.leading ?? o.size * 1.35;
  let cy = y;
  for (const line of lines) {
    text(page, line, x, cy, { ...o, width: o.maxWidth });
    cy -= leading;
  }
  return cy;
}

export function fmtDate(d: string | Date | undefined, withTime = false): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return safe(String(d));
  const opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" };
  if (withTime) Object.assign(opts, { hour: "2-digit", minute: "2-digit", hour12: true });
  return date.toLocaleString("en-IN", opts).replace(/,\s*(\d{2}:\d{2})/, " $1");
}

export function inr(n: number): string {
  const fixed = Math.abs(n).toFixed(2);
  const [whole, frac] = fixed.split(".");
  // Indian grouping: 12,34,567.00
  const last3 = whole!.slice(-3);
  const rest = whole!.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}` : last3;
  return `${n < 0 ? "-" : ""}Rs. ${grouped}.${frac}`;
}

/* ------------------------------------------------------------------ */
/* Brand chrome                                                        */
/* ------------------------------------------------------------------ */

export interface HeaderOpts {
  logoPng?: Uint8Array;
  /** Document name shown at the right of the band (e.g. "FEE RECEIPT"). */
  docTitle?: string;
  /** Band height in points. */
  height?: number;
}

/** Terracotta band + amber rule + university name/centre/tagline + building thumbnail. Returns the y just below the rule. */
export async function drawHeader(d: Doc, page: PDFPage, o: HeaderOpts = {}): Promise<number> {
  const { fonts } = d;
  const W = page.getWidth();
  const H = page.getHeight();
  const bandH = o.height ?? 92;
  const top = H - bandH;

  page.drawRectangle({ x: 0, y: top, width: W, height: bandH, color: COLORS.maroon });
  page.drawRectangle({ x: 0, y: top - 4, width: W, height: 4, color: COLORS.gold });

  // Logo (or a gold circle placeholder with "SSU").
  const logoSize = bandH - 24;
  const logoX = MARGIN;
  const logoY = top + 12;
  const logo = await tryEmbedPng(d.doc, brandLogo(o.logoPng));
  if (logo) {
    const dims = logo.scaleToFit(logoSize, logoSize);
    page.drawImage(logo, { x: logoX + (logoSize - dims.width) / 2, y: logoY + (logoSize - dims.height) / 2, width: dims.width, height: dims.height });
  } else {
    drawLogoPlaceholder(page, fonts, logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2);
  }

  const textX = logoX + logoSize + 14;
  text(page, BRAND.university, textX, top + bandH - 34, { font: fonts.serifBold, size: 22, color: COLORS.white });
  text(page, BRAND.centre, textX, top + bandH - 52, { font: fonts.sans, size: 9.5, color: COLORS.white });
  if (brandTagline()) text(page, brandTagline(), textX, top + bandH - 68, { font: fonts.serifItalic, size: 10, color: COLORS.gold });

  // Iconic building thumbnail at the right edge of the band.
  const building = await tryEmbedBuilding(d.doc);
  let rightEdge = W - MARGIN;
  if (building) {
    const bs = bandH - 16;
    page.drawImage(building, { x: W - MARGIN - bs, y: top + 8, width: bs, height: bs });
    page.drawRectangle({ x: W - MARGIN - bs, y: top + 8, width: bs, height: bs, borderColor: COLORS.gold, borderWidth: 1 });
    rightEdge = W - MARGIN - bs - 10;
  }

  if (o.docTitle) {
    const size = 13;
    const w = fonts.sansBold.widthOfTextAtSize(safe(o.docTitle).toUpperCase(), size);
    const boxW = w + 24;
    const bx = rightEdge - boxW;
    const by = top + bandH / 2 - 12;
    page.drawRectangle({ x: bx, y: by, width: boxW, height: 24, color: COLORS.gold });
    text(page, o.docTitle.toUpperCase(), bx, by + 7, { font: fonts.sansBold, size, color: COLORS.maroon, width: boxW, align: "center" });
  }
  return top - 4;
}

export function drawLogoPlaceholder(page: PDFPage, fonts: Fonts, cx: number, cy: number, r: number) {
  page.drawCircle({ x: cx, y: cy, size: r, color: COLORS.white, borderColor: COLORS.gold, borderWidth: 2 });
  page.drawCircle({ x: cx, y: cy, size: r * 0.78, borderColor: COLORS.maroon, borderWidth: 1 });
  const size = r * 0.62;
  const w = fonts.serifBold.widthOfTextAtSize("SSU", size);
  page.drawText("SSU", { x: cx - w / 2, y: cy - size * 0.35, size, font: fonts.serifBold, color: COLORS.maroon });
}

export function drawFooter(d: Doc, page: PDFPage, note?: string) {
  const { fonts } = d;
  const W = page.getWidth();
  page.drawRectangle({ x: 0, y: 0, width: W, height: 26, color: COLORS.maroon });
  page.drawLine({ start: { x: 0, y: 26 }, end: { x: W, y: 26 }, thickness: 1.5, color: COLORS.gold });
  text(page, `${BRAND.university} · ${BRAND.website}`, MARGIN, 9, { font: fonts.sans, size: 7.5, color: COLORS.white });
  if (note) text(page, note, MARGIN, 9, { font: fonts.sans, size: 7.5, color: COLORS.gold, width: W - MARGIN * 2, align: "right" });
}

/** Faint rotated watermark text across the page. */
export function drawWatermark(page: PDFPage, fonts: Fonts, label: string) {
  const W = page.getWidth();
  const H = page.getHeight();
  const size = 56;
  const w = fonts.serifBold.widthOfTextAtSize(label, size);
  page.drawText(label, {
    x: W / 2 - (w / 2) * Math.cos(Math.PI / 6),
    y: H / 2 - (w / 2) * Math.sin(Math.PI / 6) - size / 3,
    size,
    font: fonts.serifBold,
    color: COLORS.gold,
    opacity: 0.12,
    rotate: degrees(30),
  });
}

/** Decorative double border for certificates. */
export function drawCertificateBorder(page: PDFPage) {
  const W = page.getWidth();
  const H = page.getHeight();
  const m = 18;
  page.drawRectangle({ x: m, y: m, width: W - m * 2, height: H - m * 2, borderColor: COLORS.maroon, borderWidth: 3 });
  page.drawRectangle({ x: m + 6, y: m + 6, width: W - (m + 6) * 2, height: H - (m + 6) * 2, borderColor: COLORS.gold, borderWidth: 1.2 });
  // Corner ornaments
  const c = 14;
  for (const [x, y] of [
    [m + 10, m + 10],
    [W - m - 10, m + 10],
    [m + 10, H - m - 10],
    [W - m - 10, H - m - 10],
  ] as const) {
    page.drawCircle({ x, y, size: c / 2, color: COLORS.gold });
    page.drawCircle({ x, y, size: c / 4, color: COLORS.maroon });
  }
}

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

export interface Column {
  header: string;
  /** Fraction of table width or absolute points (>1). */
  width: number;
  align?: "left" | "center" | "right";
}

export interface TableOpts {
  x: number;
  y: number;
  width: number;
  columns: Column[];
  rows: Array<Array<string | number>>;
  fontSize?: number;
  rowHeight?: number;
  zebra?: boolean;
  /** Called for each row to override cell text colour (e.g. red for fail). */
  rowColor?: (row: Array<string | number>, index: number) => ReturnType<typeof rgb> | undefined;
}

/** Draws a header + rows; returns the y below the table. */
export function drawTable(d: Doc, page: PDFPage, o: TableOpts): number {
  const { fonts } = d;
  const size = o.fontSize ?? 9;
  const rowH = o.rowHeight ?? size * 2.1;
  const widths = o.columns.map((c) => (c.width <= 1 ? c.width * o.width : c.width));
  let y = o.y;

  // Header
  page.drawRectangle({ x: o.x, y: y - rowH, width: o.width, height: rowH, color: COLORS.maroon });
  let cx = o.x;
  o.columns.forEach((c, i) => {
    text(page, c.header, cx + 6, y - rowH + rowH / 2 - size / 2 + 1, { font: fonts.sansBold, size, color: COLORS.white, width: widths[i]! - 12, align: c.align ?? "left" });
    cx += widths[i]!;
  });
  y -= rowH;

  o.rows.forEach((row, ri) => {
    if (o.zebra !== false && ri % 2 === 1) page.drawRectangle({ x: o.x, y: y - rowH, width: o.width, height: rowH, color: COLORS.paleGold, opacity: 0.6 });
    page.drawLine({ start: { x: o.x, y: y - rowH }, end: { x: o.x + o.width, y: y - rowH }, thickness: 0.5, color: COLORS.line });
    const color = o.rowColor?.(row, ri);
    let x = o.x;
    o.columns.forEach((c, i) => {
      const cell = fitText(String(row[i] ?? ""), fonts.sans, size, widths[i]! - 12);
      text(page, cell, x + 6, y - rowH + rowH / 2 - size / 2 + 1, { font: fonts.sans, size, color: color ?? COLORS.ink, width: widths[i]! - 12, align: c.align ?? "left" });
      x += widths[i]!;
    });
    y -= rowH;
  });
  page.drawRectangle({ x: o.x, y, width: o.width, height: o.y - y, borderColor: COLORS.line, borderWidth: 0.6 });
  return y;
}

/** Label/value pairs in two columns. Returns y below the block. */
export function drawKeyValues(d: Doc, page: PDFPage, pairs: Array<[string, string]>, x: number, y: number, width: number, opts: { cols?: number; size?: number } = {}): number {
  const { fonts } = d;
  const cols = opts.cols ?? 2;
  const size = opts.size ?? 9.5;
  const colW = width / cols;
  const lineH = size * 2.2;
  pairs.forEach(([k, v], i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const px = x + col * colW;
    const py = y - row * lineH;
    text(page, safe(k).toUpperCase(), px, py, { font: fonts.sans, size: size - 2.5, color: COLORS.muted });
    text(page, fitText(v, fonts.sansBold, size, colW - 10), px, py - size * 1.15, { font: fonts.sansBold, size });
  });
  return y - Math.ceil(pairs.length / cols) * lineH;
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

export async function tryEmbedPng(doc: PDFDocument, bytes?: Uint8Array): Promise<PDFImage | undefined> {
  if (!bytes || !bytes.length) return undefined;
  try {
    return await doc.embedPng(bytes);
  } catch {
    try {
      return await doc.embedJpg(bytes);
    } catch {
      return undefined;
    }
  }
}

/** Build a QR PNG for `data` and embed it. */
export async function embedQr(doc: PDFDocument, data: string, px = 320): Promise<PDFImage> {
  const dataUrl = await QRCode.toDataURL(data, {
    type: "image/png",
    errorCorrectionLevel: "M",
    margin: 1,
    width: px,
    color: { dark: BRAND.maroonHex, light: "#FFFFFF" },
  });
  return doc.embedPng(dataUrl);
}

/**
 * Fetch a photo (http(s) or data: URL) and embed it. Returns undefined on any failure so
 * callers fall back to a placeholder; never throws.
 */
export async function tryEmbedPhoto(doc: PDFDocument, url?: string): Promise<PDFImage | undefined> {
  if (!url) return undefined;
  try {
    let bytes: Uint8Array;
    if (url.startsWith("data:")) {
      const b64 = url.slice(url.indexOf(",") + 1);
      bytes = new Uint8Array(Buffer.from(b64, "base64"));
    } else {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return undefined;
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
    const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
    if (isPng) return await doc.embedPng(bytes);
    if (isJpg) return await doc.embedJpg(bytes);
    return undefined;
  } catch {
    return undefined;
  }
}

/** Draw a photo scaled into a box with a border, or a placeholder silhouette. */
export function drawPhotoBox(page: PDFPage, fonts: Fonts, img: PDFImage | undefined, x: number, y: number, w: number, h: number, label = "PHOTO") {
  page.drawRectangle({ x, y, width: w, height: h, color: COLORS.white, borderColor: COLORS.maroon, borderWidth: 1 });
  if (img) {
    const dims = img.scaleToFit(w - 4, h - 4);
    page.drawImage(img, { x: x + (w - dims.width) / 2, y: y + (h - dims.height) / 2, width: dims.width, height: dims.height });
    return;
  }
  // silhouette
  const cx = x + w / 2;
  page.drawCircle({ x: cx, y: y + h * 0.66, size: w * 0.17, color: COLORS.line });
  page.drawEllipse({ x: cx, y: y + h * 0.3, xScale: w * 0.3, yScale: h * 0.2, color: COLORS.line });
  page.drawRectangle({ x, y, width: w, height: h * 0.1, color: COLORS.white });
  text(page, label, x, y + 4, { font: fonts.sans, size: 6.5, color: COLORS.muted, width: w, align: "center" });
}

/** QR with caption. Returns nothing; sized `size` square. */
export function drawQrBlock(page: PDFPage, fonts: Fonts, qr: PDFImage, x: number, y: number, size: number, caption?: string) {
  page.drawRectangle({ x: x - 3, y: y - 3, width: size + 6, height: size + 6, color: COLORS.white, borderColor: COLORS.gold, borderWidth: 1 });
  page.drawImage(qr, { x, y, width: size, height: size });
  if (caption) {
    text(page, fitText(caption, fonts.sans, 6.5, size + 24), x - 12, y - 11, { font: fonts.sans, size: 6.5, color: COLORS.muted, width: size + 24, align: "center" });
  }
}

export function signatureLine(page: PDFPage, fonts: Fonts, x: number, y: number, w: number, label: string, name?: string) {
  page.drawLine({ start: { x, y }, end: { x: x + w, y }, thickness: 0.8, color: COLORS.ink });
  if (name) text(page, name, x, y + 4, { font: fonts.serifItalic, size: 9, width: w, align: "center" });
  text(page, label, x, y - 11, { font: fonts.sans, size: 8, color: COLORS.muted, width: w, align: "center" });
}
