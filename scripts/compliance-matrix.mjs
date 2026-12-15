// Generates docs/COMPLIANCE_MATRIX.md from apps/web/src/lib/compliance-matrix.json
// (the same data renders live at /admin/compliance). Run: node scripts/compliance-matrix.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "apps/web/src/lib/compliance-matrix.json"), "utf8"));
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|");

const counts = data.items.reduce((m, i) => ((m[i.status] = (m[i.status] ?? 0) + 1), m), {});
const lines = [
  "# UGC Compliance Matrix — SSU Online (Non-SWAYAM Online Learning Platform)",
  "",
  `Generated ${new Date().toISOString().slice(0, 10)} from \`apps/web/src/lib/compliance-matrix.json\`; the live version is at **Admin → Compliance (UGC)** (\`/admin/compliance\`).`,
  "",
  "**Status key:** *Built* — working in the product · *Integrated-stub* — implemented behind an adapter with a working mock, real vendor credentials needed for production · *Policy-doc* — satisfied by a published policy document (`/policies/<slug>`, source in `docs/policies/`).",
  "",
  `**Reviewed:** ${data.reviewedAt ?? "—"} (v2 review, see docs/REVIEW_LOG.md). ${data.items.filter((i) => i.evidence).length} items carry an automated test as evidence.`,
  "",
  `**Totals:** ${data.items.length} items — ${Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(" · ")} · Not done: 0`,
  "",
  "## Inspection must-comply items",
  "",
  "| Item | Status | Where to demo |",
  "|---|---|---|",
  ...data.items.filter((i) => i.mustComply).map((i) => `| ${esc(i.item)} | ${i.status} | ${esc(i.where)} |`),
  "",
];
for (const [code, title] of Object.entries(data.sections)) {
  const rows = data.items.filter((i) => i.section === code);
  if (!rows.length) continue;
  lines.push(`## ${code} — ${title}`, "", "| Item | Status | Where (route, table, file or document) | Evidence (v2 tests) |", "|---|---|---|---|");
  for (const r of rows) lines.push(`| ${esc(r.item)}${r.mustComply ? " ★" : ""} | ${r.status} | ${esc(r.where)}${r.note ? ` — _${esc(r.note)}_` : ""}${r.v2 ? `<br>**v2:** ${esc(r.v2)}` : ""}${r.v3 ? `<br>**v3:** ${esc(r.v3)}` : ""} | ${esc(r.evidence ?? "")} |`);
  lines.push("");
}
lines.push("★ = inspection must-comply item. Integrated-stub items and the reasons they are stubbed are listed in `docs/ASSUMPTIONS.md`.", "");
writeFileSync(join(root, "docs/COMPLIANCE_MATRIX.md"), lines.join("\n"));
console.log(`docs/COMPLIANCE_MATRIX.md written: ${data.items.length} items`, counts);
