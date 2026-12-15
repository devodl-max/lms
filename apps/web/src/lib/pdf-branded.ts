import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import * as base from "@ssu/pdf";
import { getBranding } from "@/lib/branding";

/**
 * Drop-in replacement for `@ssu/pdf` that applies the platform branding (tagline from settings,
 * SSU logo, iconic building image) before every document is generated. Import `pdf` from here,
 * never from "@ssu/pdf" directly, so no PDF ever renders with a stale or hard-coded tagline.
 */
let assets: { logo: Uint8Array; building: Uint8Array } | null = null;

async function loadAssets() {
  if (assets) return assets;
  // turbopackIgnore: these are fixed files inside public/, not imports to trace.
  const dir = path.join(/* turbopackIgnore: true */ process.cwd(), "public", "brand");
  const [logo, building] = await Promise.all([readFile(path.join(dir, "pdf-logo.png")), readFile(path.join(dir, "pdf-building-thumb.jpg"))]);
  assets = { logo: new Uint8Array(logo), building: new Uint8Array(building) };
  return assets;
}

export async function applyPdfBranding() {
  const [{ tagline }, a] = await Promise.all([getBranding(), loadAssets().catch(() => null)]);
  base.configureBranding({ tagline, logoPng: a?.logo, buildingJpg: a?.building });
}

const P = base.pdf;
export const pdf = {
  receipt: async (input: Parameters<typeof P.receipt>[0]) => (await applyPdfBranding(), P.receipt(input)),
  hallTicket: async (input: Parameters<typeof P.hallTicket>[0]) => (await applyPdfBranding(), P.hallTicket(input)),
  marksheet: async (input: Parameters<typeof P.marksheet>[0]) => (await applyPdfBranding(), P.marksheet(input)),
  certificate: async (input: Parameters<typeof P.certificate>[0]) => (await applyPdfBranding(), P.certificate(input)),
  idCard: async (input: Parameters<typeof P.idCard>[0]) => (await applyPdfBranding(), P.idCard(input)),
};

export const sha256 = base.sha256;
export const divisionFor = base.divisionFor;
