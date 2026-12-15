# @ssu/pdf

Branded PDF generators (pdf-lib + qrcode). Pure ESM TypeScript, no build step. Every function returns the PDF bytes as a `Uint8Array`; the app uploads them to Supabase Storage and stores the path in the relevant `*_ref` column.

```ts
import { pdf, sha256 } from "@ssu/pdf";
import { readFile } from "node:fs/promises";

const logoPng = await readFile("public/brand/ssu-logo-240.png"); // optional; placeholder circle when omitted
const bytes = await pdf.certificate({ type: "provisional", studentName, enrolmentId, program, batch, cgpa, issuedAt, qrToken, verifyUrl, logoPng });
const hash = sha256(bytes); // store in certificates.sha256
```

| Function | Purpose | QR |
| --- | --- | --- |
| `pdf.receipt({...})` | Fee receipt with line items, total, amount in words, PAID stamp | receipt/payment ids |
| `pdf.hallTicket({...})` | Term-end exam admit card with photo, schedule table, instructions, signature lines | `verifyUrl` or hall-ticket number |
| `pdf.marksheet({...})` | Semester grade card: subject table, SGPA/CGPA tiles, grading scale, watermark | `verifyUrl` |
| `pdf.certificate({type:'provisional'|'degree', ...})` | Landscape certificate with double border, seal, signatures | `verifyUrl` |
| `pdf.idCard({...})` | CR80 student ID card (front + back pages) | `verifyUrl` or enrolment id |

Branding: terracotta `#9A3B2E` header band, amber `#D99A3E` rule, "Sri Sri University", "Centre for Distance and Online Education, Cuttack, Odisha", the tagline and the iconic building image. Tagline, logo and building are supplied at runtime with `configureBranding()`; the app does this from platform settings via `apps/web/src/lib/pdf-branded.ts` (import `pdf` from there, not from this package). Fonts are pdf-lib StandardFonts (Helvetica/Times), so text is sanitised to WinAnsi (the rupee sign becomes `Rs.`, other non-Latin characters become `?`).

Env vars: none. `photoUrl` (hall ticket, ID card) may be an `http(s)` or `data:` URL for a PNG/JPEG; anything that fails to load falls back to a placeholder silhouette, never an error.

Tip: the PNG is embedded as-is. `public/brand/ssu-logo.png` has a transparent background but adds ~600 KB to every document; `ssu-logo-240.png` is small but has an opaque dark background that shows as a square on the maroon band. Best option: resize the transparent logo once (e.g. with `sharp` to 240 px) and cache the bytes.
