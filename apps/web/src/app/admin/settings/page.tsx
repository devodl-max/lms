import { Settings, Palette, Hash, SlidersHorizontal, Server, Plug, Database, Play, Trash } from "lucide-react";
import { PageHeader, Section, Table, THead, TBody, TR, TH, TD } from "@/components/ui/blocks";
import { Input, Field, Label, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/primitives";
import { adminCtx } from "../_components/p2-lib";
import { ActionButton, ActionForm } from "../_components/p2-client";
import { RetentionTable } from "../_components/p2-retention-table";
import { PatternPreview } from "../_components/p2-pattern-preview";
import { saveTagline, saveFounder, saveBranding, saveEnrolmentPattern, saveNumbers, saveServerLocation, runRetentionPurge, runJobNow } from "./actions";

/** ADAPTER_* selectors and the secrets each real implementation needs (mirrors packages/adapters/README.md). */
const INTEGRATIONS: { name: string; env: string; real: string; secrets: string[] }[] = [
  { name: "Payment gateway", env: "ADAPTER_PAYMENT", real: "razorpay", secrets: ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"] },
  { name: "SMS", env: "ADAPTER_SMS", real: "msg91", secrets: ["MSG91_AUTH_KEY", "MSG91_SENDER_ID", "MSG91_TEMPLATE_ID"] },
  { name: "Email", env: "ADAPTER_EMAIL", real: "resend", secrets: ["RESEND_API_KEY", "EMAIL_FROM"] },
  { name: "Video hosting (primary)", env: "ADAPTER_VIDEO", real: "bunny | cloudflare", secrets: ["BUNNY_STREAM_LIBRARY_ID", "BUNNY_STREAM_API_KEY", "BUNNY_STREAM_CDN_HOST", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_STREAM_API_TOKEN"] },
  { name: "Video backup", env: "ADAPTER_VIDEO_BACKUP", real: "youtube | vimeo", secrets: ["YOUTUBE_OAUTH_TOKEN", "VIMEO_ACCESS_TOKEN"] },
  { name: "Proctoring", env: "ADAPTER_PROCTORING", real: "mettl", secrets: ["METTL_API_KEY", "METTL_SECRET"] },
  { name: "Turnitin", env: "ADAPTER_TURNITIN", real: "turnitin", secrets: ["TURNITIN_API_URL", "TURNITIN_API_KEY"] },
  { name: "Identity / Aadhaar KYC", env: "ADAPTER_IDENTITY", real: "digilocker", secrets: ["DIGILOCKER_CLIENT_ID", "DIGILOCKER_CLIENT_SECRET"] },
  { name: "Meetings (Teams)", env: "ADAPTER_MEETINGS", real: "graph", secrets: ["MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MS_SERVICE_ACCOUNT_UPN"] },
  { name: "Google Workspace", env: "ADAPTER_WORKSPACE", real: "google", secrets: ["GOOGLE_WORKSPACE_ADMIN_EMAIL", "GOOGLE_SERVICE_ACCOUNT_JSON"] },
  { name: "ERP", env: "ADAPTER_ERP", real: "http", secrets: ["ERP_BASE_URL", "ERP_API_KEY"] },
  { name: "CAPTCHA", env: "NEXT_PUBLIC_CAPTCHA_PROVIDER", real: "turnstile | hcaptcha", secrets: ["NEXT_PUBLIC_CAPTCHA_SITE_KEY", "CAPTCHA_SECRET_KEY"] },
  { name: "Web push", env: "—", real: "vapid", secrets: ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"] },
  { name: "Scheduled jobs", env: "—", real: "cron", secrets: ["CRON_SECRET", "JOB_SECRET"] },
];
const mask = (v?: string) => (!v ? null : v.length <= 4 ? "••••" : `••••••••${v.slice(-4)}`);
const JOBS = [["create-meetings", "Create Teams meetings for sessions in the next 7 days"], ["reminders", "24h / 15min class reminders, deadline reminders, scheduled announcements"], ["sync-attendance", "Pull Teams attendance reports for completed sessions"], ["dropout-risk", "Recompute dropout risk and nudge mentors"], ["retention-purge", "purge_expired_data (respects retention_until + legal hold)"], ["results", "Process results for a batch-semester (payload)"]];

export default async function SettingsPage() {
  const { admin } = await adminCtx();
  const [{ data: settings }, { data: retention }] = await Promise.all([admin.from("platform_settings").select("*"), admin.from("data_retention").select("*").order("entity")]);
  const get = <T,>(key: string, fallback: T): T => { const r = settings?.find((s) => s.key === key); return (r?.value as T) ?? fallback; };
  const branding = get("branding", { name: "Sri Sri University Online", short: "SSU Online", primary: "#9a3b2e", accent: "#d99a3e", logo: "/brand/ssu-logo.png" });
  const tagline = get<string>("tagline", "");
  const founder = get("content_founder", { title: "Our Founder", name: "Gurudev Sri Sri Ravi Shankar", body_md: "", quote: "", about_url: "https://srisriuniversity.edu.in/", image: "/brand/founder-gurudev.webp", approved: false });
  const pattern = get<string>("enrolment_id_pattern", "SSU/OL/{PROGRAM}/{YEAR}/{SEQ:4}");
  const sessionLimits = get("session_limits", { max_sessions: 3, idle_minutes: 60 });
  const concurrent = get("concurrent_users", { design: 5000, tested: 2000 });
  const server = get("server_location", { provider: "Supabase (AWS)", region: "ap-south-1 (Mumbai, India)", cdn: "Vercel Edge Network", dr_region: "" });
  const sec = (k: string) => process.env[k];

  return (
    <div>
      <PageHeader title="Platform settings" subtitle="Tagline, public content, branding, enrolment-ID pattern, limits, server location, integration credentials (masked), retention and jobs." icon={Settings} />
      <Tabs defaultValue="branding">
        <TabsList>
          <TabsTrigger value="branding"><Palette /> Branding &amp; content</TabsTrigger>
          <TabsTrigger value="ids"><Hash /> Enrolment IDs</TabsTrigger>
          <TabsTrigger value="limits"><SlidersHorizontal /> Limits</TabsTrigger>
          <TabsTrigger value="server"><Server /> Server</TabsTrigger>
          <TabsTrigger value="integrations"><Plug /> Integrations</TabsTrigger>
          <TabsTrigger value="retention"><Database /> Retention</TabsTrigger>
          <TabsTrigger value="jobs"><Play /> Jobs</TabsTrigger>
        </TabsList>

        <TabsContent value="branding">
          <Section title="Tagline" description="Shown with the logo on public pages, the login page, the application form, workspace headers, email footers and every PDF.">
            <ActionForm action={saveTagline} className="ssu-card max-w-2xl p-5" submitLabel="Save tagline">
              <Field label="Tagline" required hint="Single source for the whole platform."><Input name="tagline" defaultValue={tagline} required maxLength={80} data-testid="tagline-input" /></Field>
            </ActionForm>
          </Section>

          <Section title="Our Founder page" description="Landing-page section and /about/founder. The draft must be approved by the university before go-live.">
            <ActionForm action={saveFounder} className="ssu-card max-w-3xl p-5" submitLabel="Save founder page">
              <div className={founder.approved ? "mb-2 rounded-lg bg-green/10 px-3 py-2 text-sm text-green" : "mb-2 rounded-lg bg-gold/20 px-3 py-2 text-sm text-ink"}>{founder.approved ? "Approved for publication." : "Draft — awaiting university approval."}</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Section title" required><Input name="title" defaultValue={founder.title} required /></Field>
                <Field label="Name" required><Input name="name" defaultValue={founder.name} required /></Field>
              </div>
              <Field label="Introduction (Markdown)" required hint="3–4 paragraphs. The first paragraph also appears on the landing page."><Textarea name="body_md" rows={12} defaultValue={founder.body_md} required /></Field>
              <Field label="Approved quote" hint="Leave empty until the university supplies an approved quote."><Textarea name="quote" rows={2} defaultValue={founder.quote} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Official About page URL" required><Input name="about_url" type="url" defaultValue={founder.about_url} required /></Field>
                <Field label="Portrait URL" required><Input name="image" defaultValue={founder.image} required /></Field>
              </div>
              <Field label="Replace portrait (optional)" hint="JPEG, PNG or WebP under 3 MB."><Input type="file" name="image_file" accept="image/jpeg,image/png,image/webp" /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="approved" defaultChecked={founder.approved} className="h-4 w-4 accent-[var(--ssu-maroon)]" /> Text approved by the university</label>
            </ActionForm>
          </Section>

          <Section title="Platform name & logo" description="Used in page titles and emails.">
            <ActionForm action={saveBranding} className="ssu-card max-w-2xl p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="University / platform name" required><Input name="name" defaultValue={branding.name} required /></Field>
                <Field label="Short name" required><Input name="short" defaultValue={branding.short} required /></Field>
                <Field label="Logo URL" required className="sm:col-span-2"><Input name="logo" defaultValue={branding.logo} required /></Field>
              </div>
            </ActionForm>
            <div className="mt-4 max-w-2xl">
              <div className="mb-2 text-sm font-medium">Palette (from the iconic SSU building — design tokens in globals.css)</div>
              <div className="flex flex-wrap gap-2">
                {[["Terracotta", "#9a3b2e"], ["Sand", "#eadbc4"], ["Dusk blue", "#24456f"], ["Lamp amber", "#d99a3e"], ["Cream", "#fbf6ee"]].map(([n, c]) => (
                  <div key={n} className="flex items-center gap-2 rounded-lg border bg-card px-2 py-1 text-xs"><span className="h-5 w-5 rounded" style={{ background: c }} /> {n} <span className="font-mono text-muted-foreground">{c}</span></div>
                ))}
              </div>
            </div>
          </Section>
        </TabsContent>

        <TabsContent value="ids">
          <Section title="Enrolment ID pattern" description="Tokens: {PROGRAM} (code), {YEAR}, {SEQ:n} (zero-padded sequence per program-year). Applied by lms.next_enrolment_id() at enrolment.">
            <ActionForm action={saveEnrolmentPattern} className="ssu-card max-w-2xl p-5">
              <PatternPreview initial={pattern} />
            </ActionForm>
          </Section>
        </TabsContent>

        <TabsContent value="limits">
          <Section title="Limits & defaults">
            <ActionForm action={saveNumbers} className="ssu-card max-w-3xl p-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Mentor cap (learners per mentor)" required hint="UGC: 1 : 250"><Input type="number" name="mentor_cap" defaultValue={get("mentor_cap", 250)} min={1} max={1000} required /></Field>
                <Field label="Join button lead (minutes)" required><Input type="number" name="join_button_lead_minutes" defaultValue={get("join_button_lead_minutes", 15)} min={0} max={120} required /></Field>
                <Field label="Inactive-days threshold" required hint="Nudges + dropout risk"><Input type="number" name="inactive_days_threshold" defaultValue={get("inactive_days_threshold", 7)} min={1} max={90} required /></Field>
                <Field label="Max concurrent sessions / user" required hint="Older devices are signed out at the next sign-in"><Input type="number" name="max_sessions" defaultValue={sessionLimits.max_sessions} min={1} max={10} required /></Field>
                <Field label="Idle timeout (minutes)" required hint="Signed out after this long without activity (1-minute warning)"><Input type="number" name="idle_minutes" defaultValue={sessionLimits.idle_minutes} min={5} max={720} required /></Field>
                <Field label="Re-evaluation window (days)" required hint="After results are published"><Input type="number" name="re_evaluation_window_days" defaultValue={get("re_evaluation_window_days", 15)} min={1} max={90} required /></Field>
                <Field label="Concurrent users — design capacity" required><Input type="number" name="design" defaultValue={concurrent.design} min={1} required /></Field>
                <Field label="Concurrent users — load-tested" required><Input type="number" name="tested" defaultValue={concurrent.tested} min={0} required /></Field>
                <div />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="download_default" defaultChecked={get<boolean>("download_default", false) === true} className="h-4 w-4 accent-[var(--ssu-maroon)]" /> New content downloadable by default</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="social_share" defaultChecked={get<boolean>("social_share", false) === true} className="h-4 w-4 accent-[var(--ssu-maroon)]" /> Social-media share buttons (off by default)</label>
              </div>
            </ActionForm>
          </Section>
        </TabsContent>

        <TabsContent value="server">
          <Section title="Server location statement" description="Shown on /server-location and in the compliance pack (UGC section E).">
            <ActionForm action={saveServerLocation} className="ssu-card max-w-2xl p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Cloud provider" required><Input name="provider" defaultValue={server.provider} required /></Field>
                <Field label="Primary region" required><Input name="region" defaultValue={server.region} required /></Field>
                <Field label="CDN / edge" required><Input name="cdn" defaultValue={server.cdn} required /></Field>
                <Field label="DR / backup region"><Input name="dr_region" defaultValue={server.dr_region ?? ""} /></Field>
              </div>
            </ActionForm>
          </Section>
        </TabsContent>

        <TabsContent value="integrations">
          <Section title="Integration credentials (masked, read-only)" description="Credentials are environment variables (never stored in the database). Set ADAPTER_<NAME>=<real> plus the secrets in .env / Vercel project settings and redeploy.">
            <Table>
              <THead><TR><TH>Integration</TH><TH>Selector</TH><TH>Mode</TH><TH>Secrets</TH></TR></THead>
              <TBody>
                {INTEGRATIONS.map((i) => {
                  const mode = i.env === "—" ? (i.secrets.some((s) => !!sec(s)) ? "configured" : "not set") : (sec(i.env) ?? "mock");
                  const isMock = mode === "mock" || mode === "not set";
                  return (
                    <TR key={i.name}>
                      <TD className="font-medium">{i.name}</TD>
                      <TD className="font-mono text-xs">{i.env !== "—" ? `${i.env}=${sec(i.env) ?? "mock"}` : "—"}<div className="text-[10px] text-muted-foreground">real: {i.real}</div></TD>
                      <TD><Badge variant={isMock ? "gold" : "success"}>{mode}</Badge></TD>
                      <TD><div className="flex flex-wrap gap-1">{i.secrets.map((s) => <span key={s} className="rounded-md border px-1.5 py-0.5 font-mono text-[10px]">{s}: {mask(sec(s)) ?? <span className="text-destructive">unset</span>}</span>)}</div></TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </Section>
        </TabsContent>

        <TabsContent value="retention">
          <Section title="Data retention periods" description="purge_expired_data never deletes proctoring data before retention_until or while a legal hold is set." actions={<ActionButton variant="destructive" icon={Trash} confirm="Run the retention purge now? Only rows past their retention date without legal hold are deleted." action={runRetentionPurge}>Run retention purge now</ActionButton>}>
            <RetentionTable rows={retention ?? []} />
          </Section>
        </TabsContent>

        <TabsContent value="jobs">
          <Section title="Scheduled jobs" description="Vercel cron hits /api/cron/<job> with CRON_SECRET. Trigger a run now for demos or catch-up.">
            <div className="grid gap-3 sm:grid-cols-2">
              {JOBS.map(([job, desc]) => (
                <div key={job} className="ssu-card flex items-center justify-between gap-3 p-4">
                  <div><div className="font-mono text-sm font-semibold">{job}</div><div className="text-xs text-muted-foreground">{desc}</div></div>
                  <ActionButton size="sm" variant="outline" icon={Play} action={runJobNow.bind(null, job)} refresh={false}>Run now</ActionButton>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground"><Label>Note:</Label> if CRON_SECRET / JOB_SECRET is unset the buttons explain how to run jobs manually.</p>
          </Section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
