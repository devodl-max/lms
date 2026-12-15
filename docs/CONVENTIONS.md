# Engineering conventions (read before adding code)

Monorepo: `apps/web` (Next.js 16 App Router, React 19, TypeScript, Tailwind 4), `packages/adapters`, `packages/pdf`, `supabase/migrations`, `supabase/functions`, `seed`, `tests`, `docs`.

## Next.js 16 specifics
- Middleware is `src/proxy.ts` (exports `proxy`). Do not add `middleware.ts`.
- Page props: `PageProps<"/route">` and `LayoutProps<"/route">` globals; `params`/`searchParams` are **Promises** — `const { id } = await params`.
- Server Components by default; add `"use client"` only for interactivity. Server Actions live in `actions.ts` with `"use server"` at top.
- `next/image` for all images. Brand assets in `public/brand/*`, built by `node scripts/brand-assets.mjs` from `/brand-assets`. The iconic building is the only building image: use `BRAND_IMG` from `@/lib/branding` (building, buildingWide, buildingSquare, campus for About/Help/Verify, founder). Never hard-code the tagline; read it with `getBranding()`. PDFs: import `pdf` from `@/lib/pdf-branded`.

## Data access
- RLS client (as signed-in user): `const supabase = await createClient()` from `@/lib/supabase/server`.
- Service role (bypass RLS, server only, after checking role): `createAdminClient()` from the same module.
- Browser: `createClient()` from `@/lib/supabase/client`.
- Session: `getSessionUser()` (cached) or `requireRole("admin")` / `requireRole(["faculty","admin"])` from `@/lib/auth` (redirects if not allowed). `super_admin` passes every check.
- DB types: `import type { Database, Tables } from "@/lib/db/types"` — `Tables<"enrolments">`.
- Audit: `await logActivity("action.name", "entity_type", entityId, { meta })` from `@/lib/auth` on every meaningful action.
- DB functions (call with `supabase.rpc(name, args)`): `log_activity`, `transition_application`, `transition_enrolment`, `assign_mentor`, `mentor_load`, `enrol_from_application`, `chapter_unlocked`, `grade_quiz_attempt`, `auto_grade_exam_attempt`, `compute_internal_marks`, `grade_for`, `process_results`, `run_promotion`, `check_degree_eligibility`, `learner_velocity`, `dropout_risk`, `generate_sessions`, `clone_curriculum`, `export_my_data`, `purge_expired_data`, `verify_certificate`, `student_dashboard`.

## Workspaces & routing
- `/student/*`, `/faculty/*`, `/admin/*`, `/mentor/*`, `/evaluator/*`, `/proctor/*` each have a `layout.tsx` using `<RoleLayout role="student" allow="student">` (already created). Nav items are in `src/components/layout/nav-config.ts` — every href there must resolve to a page.
- `/me/*` account pages, `/apply/*` public application, `/verify/[token]` public certificate check, `/help`, `/sitemap`, `/privacy`, `/server-location`, `/status`.
- `/api/webhooks/*` (payments, proctoring, turnitin), `/api/v1/*` (ERP/exam/… REST with API keys), `/api/health`.

## UI kit (`@/components/ui`)
- `button` (`Button` variants: default|gold|secondary|outline|ghost|link|destructive|success, `loading`), `card` (Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter), `input` (Input, Textarea, Label, Field, Select), `badge` (Badge, StatusBadge), `primitives` (Dialog*, Tabs*, Progress, Switch, Checkbox, Tooltip, DropdownMenu*, Avatar), `blocks` (PageHeader, StatCard, ActionTile, EmptyState, Section, Skeleton, Table/THead/TBody/TR/TH/TD, LinkButton, Steps).
- Icons: `lucide-react`. Toasts: `import { toast } from "sonner"`. Charts: `recharts` (client components only).
- Helpers in `@/lib/utils`: `cn, fmtDate, fmtDateTime, fmtTime, fromNow, inr, pct, initials, titleCase, validContentName, statusColor, ROLE_HOME, ROLE_LABEL`.

## Design language (SSU theme)
- Colours: maroon `bg-primary`/`text-primary`, gold `bg-gold`, cream page background, green `text-green` for success. Headings use `font-display` (Playfair). Gradient hero: `ssu-gradient`.
- **Less text, more visuals**: every workspace landing page = `PageHeader` with an image + `StatCard` row + `ActionTile` grid. Use icons and status pills instead of sentences. Empty states via `EmptyState`.
- Mobile-first, keyboard navigable, labels on all inputs, `aria-label` on icon buttons. Respect `html[data-lowbw="1"]` by adding `className="decorative"` to decorative images.

## Adapters (`@ssu/adapters`)
`import { adapters } from "@ssu/adapters"` → `adapters.payment`, `.sms`, `.email`, `.video`, `.videoBackup`, `.proctoring`, `.turnitin`, `.identity`, `.meetings`, `.workspace`, `.erp`, `.scorm`. Each resolves to the real or mock implementation from `ADAPTER_*` env vars. Mock implementations must make every flow work end-to-end with no credentials and log what they "sent".

## PDFs (`@ssu/pdf`)
`import { pdf } from "@ssu/pdf"` → `pdf.receipt(...)`, `pdf.hallTicket(...)`, `pdf.marksheet(...)`, `pdf.certificate(...)`, `pdf.idCard(...)` return `Uint8Array`. Upload to Supabase Storage via admin client, store the path in `*_ref` columns, serve via signed URLs.

## Testing
- Unit: vitest in `apps/web` (`pnpm test`). E2E: Playwright in `tests/` (`pnpm test:e2e`).
- After building a segment, run `pnpm --filter @ssu/web typecheck` and `pnpm --filter @ssu/web lint` and fix what you introduced.

## Assumptions log
Anything stubbed, defaulted or deviated goes in `docs/ASSUMPTIONS.md` as a numbered entry: what, why, where in code, how to change.
