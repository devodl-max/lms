/**
 * @ssu/pdf - branded PDF generators for the SSU ODL LMS. Every function returns the PDF bytes
 * as a Uint8Array; the app uploads them to Supabase Storage and stores the path in `*_ref`.
 */
import { createHash } from "node:crypto";
import { certificate } from "./certificate";
import { hallTicket } from "./hall-ticket";
import { idCard } from "./id-card";
import { marksheet } from "./marksheet";
import { receipt } from "./receipt";

export const pdf = { receipt, hallTicket, marksheet, certificate, idCard } as const;

export { receipt, hallTicket, marksheet, certificate, idCard };
export { divisionFor } from "./certificate";
export { BRAND, configureBranding, type BrandingConfig } from "./layout";
export type * from "./types";

/** Hex SHA-256 of the document bytes, stored in certificates.sha256 for tamper checks. */
export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
