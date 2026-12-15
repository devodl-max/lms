import "server-only";
import { getBranding } from "@/lib/branding";
import { createHash, randomBytes } from "node:crypto";
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";
import { requireRole, logActivity } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { notifyUser } from "@/lib/notify";
import type { Database, Json } from "@/lib/db/types";

/* ------------------------------------------------------------------ */
/* Common types                                                        */
/* ------------------------------------------------------------------ */
export type ActionResult = { ok: boolean; message?: string; data?: Record<string, unknown> };
export type AdminClient = ReturnType<typeof createAdminClient>;
export type NotificationChannel = Database["public"]["Enums"]["notification_channel"];

export const ok = (message?: string, data?: Record<string, unknown>): ActionResult => ({ ok: true, message, data });
export const fail = (message: string): ActionResult => ({ ok: false, message });

/** requireRole(admin) + service-role client. Every admin server action starts here. */
export async function adminCtx() {
  const user = await requireRole(["admin", "super_admin"]);
  const admin = createAdminClient();
  return { user, admin };
}

/** FormData → plain object of trimmed strings (multi-valued keys become arrays). */
export function formObject(fd: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(fd.keys())) {
    const all = fd.getAll(key).filter((v): v is string => typeof v === "string").map((v) => v.trim());
    out[key] = all.length > 1 || key.endsWith("[]") ? all : (all[0] ?? "");
  }
  return out;
}

export function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function sha256(bytes: Uint8Array | string) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function randomHex(bytes = 16) {
  return randomBytes(bytes).toString("hex");
}

/* ------------------------------------------------------------------ */
/* Pagination helpers                                                  */
/* ------------------------------------------------------------------ */
export type SP = Record<string, string | string[] | undefined>;
export function spStr(sp: SP, key: string, fallback = "") {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v) ?? fallback;
}
export function pageRange(sp: SP, pageSize = 25) {
  const page = Math.max(1, parseInt(spStr(sp, "page", "1"), 10) || 1);
  return { page, pageSize, from: (page - 1) * pageSize, to: page * pageSize - 1 };
}

/* ------------------------------------------------------------------ */
/* Profile lookups (join in memory to avoid FK-name ambiguity)         */
/* ------------------------------------------------------------------ */
export type ProfileLite = { id: string; full_name: string; email: string | null; mobile: string | null; roles: Database["public"]["Enums"]["user_role"][]; photo_url: string | null };
export async function profilesMap(admin: AdminClient, ids: (string | null | undefined)[]): Promise<Map<string, ProfileLite>> {
  const uniq = Array.from(new Set(ids.filter((x): x is string => !!x)));
  const map = new Map<string, ProfileLite>();
  for (let i = 0; i < uniq.length; i += 500) {
    const { data } = await admin.from("profiles").select("id, full_name, email, mobile, roles, photo_url").in("id", uniq.slice(i, i + 500));
    (data ?? []).forEach((p) => map.set(p.id, p as ProfileLite));
  }
  return map;
}

/* ------------------------------------------------------------------ */
/* Notifications (templates + fan-out through adapters when present)   */
/* ------------------------------------------------------------------ */
export function renderTemplate(tpl: string, vars: Record<string, string | number | null | undefined>) {
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => String(vars[k] ?? ""));
}

type AdaptersShape = {
  payment?: { refund(i: { paymentId: string; amount: number; reason?: string }): Promise<{ refundId: string; status: string }> };
  email?: { send(i: { to: string | string[]; subject: string; html?: string; text?: string }): Promise<{ id: string; status: string }> };
  sms?: { send(i: { to: string; text?: string; template?: string; vars?: Record<string, string | number> }): Promise<unknown> };
  erp?: unknown;
};
/** Lazy, shape-tolerant access to `@ssu/adapters` (never throws). */
export async function loadAdapters(): Promise<AdaptersShape | null> {
  try {
    const mod = (await import("@ssu/adapters")) as unknown as { adapters?: AdaptersShape };
    return mod.adapters ?? null;
  } catch {
    return null;
  }
}

/**
 * Notify many users. Templated sends go through `@/lib/notify` (`notifyUser`, which renders
 * `notification_templates` and fans out via adapters). Ad-hoc messages (titleOverride/bodyOverride,
 * no template) are inserted directly and fanned out here.
 */
export async function notifyUsers(
  admin: AdminClient,
  userIds: string[],
  templateKey: string,
  vars: Record<string, string | number | null | undefined>,
  opts: { link?: string; channels?: NotificationChannel[]; titleOverride?: string; bodyOverride?: string } = {},
): Promise<{ inserted: number; email: number; sms: number }> {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!ids.length) return { inserted: 0, email: 0, sms: 0 };
  if (!opts.titleOverride && !opts.bodyOverride) {
    let inserted = 0, email = 0, sms = 0;
    for (const userId of ids) {
      try {
        const r = await notifyUser({ userId, templateKey, vars, channels: opts.channels, link: opts.link });
        if (!r.skipped) inserted++;
        const d = (r as unknown as { delivered?: string[] }).delivered ?? [];
        if (d.includes("email")) email++;
        if (d.includes("sms")) sms++;
      } catch { /* best effort */ }
    }
    return { inserted, email, sms };
  }
  const { data: tpl } = await admin.from("notification_templates").select("*").eq("key", templateKey).maybeSingle();
  const title = opts.titleOverride ?? (tpl ? renderTemplate(tpl.subject, vars) : templateKey);
  const bodyTpl = opts.bodyOverride ?? tpl?.body ?? "";
  const channels = opts.channels ?? tpl?.channels ?? ["dashboard"];
  const profiles = await profilesMap(admin, ids);
  let inserted = 0;
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = chunk.map((uid) => ({
      user_id: uid,
      type: templateKey,
      title,
      body: renderTemplate(bodyTpl, { ...vars, name: vars.name ?? profiles.get(uid)?.full_name ?? "" }),
      link: opts.link ?? null,
      payload: vars as Json,
      delivered_channels: channels,
    }));
    const { error } = await admin.from("notifications").insert(rows);
    if (!error) inserted += rows.length;
  }
  let email = 0, sms = 0;
  const adapters = await loadAdapters();
  if (adapters && ids.length <= 2000) {
    for (const uid of ids) {
      const p = profiles.get(uid);
      if (!p) continue;
      if (channels.includes("email") && p.email && adapters.email) {
        try { await adapters.email.send({ to: p.email, subject: title, text: renderTemplate(bodyTpl, { ...vars, name: p.full_name }) }); email++; } catch { /* mock/real failure must not break flow */ }
      }
      if (channels.includes("sms") && p.mobile && adapters.sms) {
        try { await adapters.sms.send({ to: p.mobile, text: renderTemplate(tpl?.sms ?? bodyTpl, { ...vars, name: p.full_name }).slice(0, 320) }); sms++; } catch { /* ignore */ }
      }
    }
  }
  return { inserted, email, sms };
}

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */
export async function uploadPdf(admin: AdminClient, bucket: string, path: string, bytes: Uint8Array) {
  const { error } = await admin.storage.from(bucket).upload(path, Buffer.from(bytes), { contentType: "application/pdf", upsert: true });
  if (error) throw new Error(`Upload failed (${bucket}/${path}): ${error.message}`);
  return path;
}
export async function signedUrl(admin: AdminClient, bucket: string, path: string, seconds = 300) {
  const { data } = await admin.storage.from(bucket).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

/* ------------------------------------------------------------------ */
/* PDF: dynamic @ssu/pdf with inline pdf-lib fallback                  */
/* ------------------------------------------------------------------ */
/** Input shapes mirror `@ssu/pdf` (packages/pdf/src/types.ts) so the package is used when present. */
export type MarksheetRow = { code: string; subject: string; credits: number; internal: number; external: number; total: number; grade: string; points: number };
export type MarksheetInput = { studentName: string; enrolmentId: string; program: string; batch: string; semester: string | number; rows: MarksheetRow[]; sgpa: number; cgpa?: number; result: string; issuedAt: string; qrToken: string; verifyUrl: string; serialNo?: string };
export type CertificateInput = { type: "provisional" | "degree"; studentName: string; enrolmentId: string; program: string; batch: string; cgpa: number; issuedAt: string; qrToken: string; verifyUrl: string; serialNo?: string };
export type ReceiptInput = { receiptNo: string; studentName: string; enrolmentId?: string; program: string; items: { label: string; amount: number }[]; total: number; paidAt: string; paymentId: string; gateway: string; invoiceNo?: string; email?: string; mobile?: string };
export type HallTicketInput = { hallTicketNo: string; studentName: string; enrolmentId: string; program: string; batch: string; semester?: string | number; exams: { subject: string; code?: string; date: string; time: string; duration: string; mode?: string }[]; instructions: string[]; qrToken?: string; verifyUrl?: string };
type PdfApi = {
  marksheet?: (input: MarksheetInput) => Promise<Uint8Array>;
  certificate?: (input: CertificateInput) => Promise<Uint8Array>;
  receipt?: (input: ReceiptInput) => Promise<Uint8Array>;
  hallTicket?: (input: HallTicketInput) => Promise<Uint8Array>;
};
async function loadPdf(): Promise<PdfApi | null> {
  try {
    const mod = (await import("@/lib/pdf-branded")) as unknown as { pdf?: PdfApi };
    return mod.pdf ?? null;
  } catch {
    return null;
  }
}
async function tryPkg<K extends keyof PdfApi>(kind: K, input: Parameters<NonNullable<PdfApi[K]>>[0]): Promise<Uint8Array | null> {
  const api = await loadPdf();
  const fn = api?.[kind] as ((i: typeof input) => Promise<Uint8Array>) | undefined;
  if (!fn) return null;
  try {
    const out = await fn(input);
    return out instanceof Uint8Array && out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

export type DocSpec = {
  title: string;
  subtitle?: string;
  kv?: [string, string][];
  table?: { headers: string[]; rows: (string | number | null | undefined)[][] };
  paragraphs?: string[];
  qrText?: string;
  footer?: string;
  landscape?: boolean;
};

const MAROON = rgb(0.604, 0.231, 0.18);
const GOLD = rgb(0.851, 0.604, 0.243);
const INK = rgb(0.165, 0.1, 0.08);
const GREY = rgb(0.45, 0.45, 0.45);

function drawText(page: PDFPage, text: string, x: number, y: number, size: number, font: PDFFont, color = INK, maxWidth?: number) {
  let t = text.replace(/[^\x20-\x7E]/g, (c) => (c === "₹" ? "Rs." : "?"));
  if (maxWidth) {
    while (t.length > 1 && font.widthOfTextAtSize(t, size) > maxWidth) t = t.slice(0, -2) + "…".replace("…", ".");
  }
  page.drawText(t, { x, y, size, font, color });
}

/** Generic university-letterhead document used as the fallback for every PDF kind. */
export async function buildDocPdf(spec: DocSpec): Promise<Uint8Array> {
  const { tagline } = await getBranding();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const size: [number, number] = spec.landscape ? [842, 595] : [595, 842];
  const margin = 40;
  let page = doc.addPage(size);
  const W = size[0];
  let y = size[1] - margin;

  const header = () => {
    page.drawRectangle({ x: 0, y: size[1] - 70, width: W, height: 70, color: MAROON });
    page.drawRectangle({ x: 0, y: size[1] - 73, width: W, height: 3, color: GOLD });
    drawText(page, "SRI SRI UNIVERSITY", margin, size[1] - 32, 16, bold, rgb(1, 1, 1));
    drawText(page, `Centre for Distance and Online Education (CDOE)  ·  ${tagline}`, margin, size[1] - 50, 9, font, rgb(1, 1, 0.85));
    y = size[1] - 100;
  };
  const ensure = (need: number) => {
    if (y - need < margin + 30) {
      page = doc.addPage(size);
      header();
    }
  };
  header();
  drawText(page, spec.title, margin, y, 18, bold, MAROON); y -= 22;
  if (spec.subtitle) { drawText(page, spec.subtitle, margin, y, 10, font, GREY); y -= 16; }
  y -= 6;
  if (spec.kv?.length) {
    for (const [k, v] of spec.kv) {
      ensure(16);
      drawText(page, k, margin, y, 9.5, bold, GREY);
      drawText(page, v, margin + 160, y, 10, font, INK, W - margin * 2 - 160);
      y -= 15;
    }
    y -= 8;
  }
  if (spec.paragraphs?.length) {
    for (const p of spec.paragraphs) {
      const words = p.split(/\s+/);
      let line = "";
      for (const w of words) {
        const test = line ? line + " " + w : w;
        if (font.widthOfTextAtSize(test, 10) > W - margin * 2) {
          ensure(14); drawText(page, line, margin, y, 10, font); y -= 14; line = w;
        } else line = test;
      }
      if (line) { ensure(14); drawText(page, line, margin, y, 10, font); y -= 14; }
      y -= 6;
    }
  }
  if (spec.table) {
    const cols = spec.table.headers.length;
    const colW = (W - margin * 2) / Math.max(cols, 1);
    const drawHead = () => {
      page.drawRectangle({ x: margin, y: y - 4, width: W - margin * 2, height: 18, color: rgb(0.96, 0.93, 0.86) });
      spec.table!.headers.forEach((h, i) => drawText(page, h, margin + i * colW + 4, y, 8.5, bold, MAROON, colW - 8));
      y -= 18;
    };
    ensure(40);
    drawHead();
    for (const row of spec.table.rows) {
      if (y - 16 < margin + 30) { page = doc.addPage(size); header(); drawHead(); }
      row.forEach((c, i) => drawText(page, c == null ? "" : String(c), margin + i * colW + 4, y, 8.5, font, INK, colW - 8));
      page.drawLine({ start: { x: margin, y: y - 5 }, end: { x: W - margin, y: y - 5 }, thickness: 0.4, color: rgb(0.85, 0.85, 0.85) });
      y -= 16;
    }
  }
  if (spec.qrText) {
    try {
      const png = await QRCode.toBuffer(spec.qrText, { width: 120, margin: 1 });
      const img = await doc.embedPng(png);
      ensure(140);
      page.drawImage(img, { x: W - margin - 110, y: Math.max(margin + 30, y - 110), width: 110, height: 110 });
      drawText(page, "Scan to verify", W - margin - 105, Math.max(margin + 20, y - 122), 8, font, GREY);
    } catch { /* QR optional */ }
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawRectangle({ x: 0, y: 0, width: W, height: 22, color: rgb(0.97, 0.96, 0.93) });
    drawText(p, spec.footer ?? `Generated ${new Date().toISOString().slice(0, 10)} · Sri Sri University ODL · Page ${i + 1}/${pages.length}`, margin, 8, 7.5, font, GREY);
  });
  return doc.save();
}

export async function marksheetPdf(input: MarksheetInput) {
  return (await tryPkg("marksheet", input)) ?? buildDocPdf({
    title: `Statement of Marks - Semester ${input.semester}`,
    subtitle: "Online & Distance Learning Programme",
    kv: [["Student", input.studentName], ["Enrolment ID", input.enrolmentId], ["Programme", input.program], ["Batch", input.batch], ["Issued on", input.issuedAt.slice(0, 10)]],
    table: { headers: ["Code", "Subject", "Credits", "Internal", "External", "Total", "Grade", "Points"], rows: input.rows.map((r) => [r.code, r.subject, r.credits, r.internal, r.external, r.total, r.grade, r.points]) },
    paragraphs: [`SGPA: ${input.sgpa}    Result: ${input.result}${input.cgpa != null ? `    CGPA: ${input.cgpa}` : ""}`],
    qrText: input.verifyUrl,
  });
}

export async function certificatePdf(input: CertificateInput) {
  return (await tryPkg("certificate", input)) ?? buildDocPdf({
    title: input.type === "degree" ? "Degree Certificate" : "Provisional Certificate",
    subtitle: "Awarded under the Online & Distance Learning mode recognised by UGC (DEB)",
    paragraphs: [
      `This is to certify that ${input.studentName} (Enrolment ID ${input.enrolmentId}) has ${input.type === "degree" ? "been awarded the degree of" : "successfully completed all requirements of"} ${input.program}, batch ${input.batch}, with a CGPA of ${input.cgpa}.`,
      `Issued on ${input.issuedAt.slice(0, 10)}. Certificate token ${input.qrToken}. Verify authenticity at ${input.verifyUrl}.`,
    ],
    kv: [["Student", input.studentName], ["Enrolment ID", input.enrolmentId], ["Programme", input.program], ["CGPA", String(input.cgpa)]],
    qrText: input.verifyUrl,
    landscape: true,
  });
}

export async function receiptPdf(input: ReceiptInput) {
  return (await tryPkg("receipt", input)) ?? buildDocPdf({
    title: `Fee Receipt ${input.receiptNo}`,
    kv: [["Received from", input.studentName], ["Enrolment ID", input.enrolmentId ?? "-"], ["Programme", input.program], ["Invoice", input.invoiceNo ?? "-"], ["Gateway / mode", input.gateway], ["Reference", input.paymentId], ["Paid on", input.paidAt.replace("T", " ").slice(0, 16)], ["Amount", `Rs. ${input.total.toLocaleString("en-IN")}`]],
    table: input.items.length ? { headers: ["Item", "Amount (Rs.)"], rows: input.items.map((l) => [l.label, l.amount]) } : undefined,
    paragraphs: ["This is a system-generated receipt and does not require a signature."],
    qrText: `SSU-RECEIPT|${input.receiptNo}|${input.paymentId}|${input.total}`,
  });
}

export async function hallTicketPdf(input: HallTicketInput) {
  return (await tryPkg("hallTicket", input)) ?? buildDocPdf({
    title: `Hall Ticket ${input.hallTicketNo}`,
    subtitle: `${input.program} · ${input.batch}${input.semester ? ` · Semester ${input.semester}` : ""}`,
    kv: [["Student", input.studentName], ["Enrolment ID", input.enrolmentId]],
    table: { headers: ["Code", "Subject", "Date", "Time", "Duration", "Mode"], rows: input.exams.map((e) => [e.code ?? "", e.subject, e.date, e.time, e.duration, e.mode ?? "Online proctored"]) },
    paragraphs: input.instructions,
    qrText: input.verifyUrl ?? `SSU-HALLTICKET|${input.hallTicketNo}|${input.enrolmentId}`,
  });
}

/** platform_settings.mentor_cap (default 250). */
export async function mentorCap(admin: AdminClient) {
  const { data } = await admin.from("platform_settings").select("value").eq("key", "mentor_cap").maybeSingle();
  const n = Number(data?.value ?? 250);
  return Number.isFinite(n) && n > 0 ? n : 250;
}

/* ------------------------------------------------------------------ */
/* Audit shortcut                                                      */
/* ------------------------------------------------------------------ */
export async function audit(action: string, entityType: string, entityId: string | undefined, meta: Record<string, unknown> = {}) {
  await logActivity(action, entityType, entityId, meta);
}
