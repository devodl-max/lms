import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, GraduationCap, Search, RotateCcw, Clock, ShieldCheck, Smartphone, Wallet, CalendarDays } from "lucide-react";
import { PublicShell } from "@/components/layout/public-shell";
import { EmptyState, Steps } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { createAdminClient } from "@/lib/supabase/server";
import { APPLICATION_STEPS, eligibilitySummary, firstInstalment } from "@/lib/apply";
import { inr } from "@/lib/utils";

export const metadata: Metadata = { title: "Apply online" };
export const revalidate = 120;

export default async function ApplyIndex() {
  const admin = createAdminClient();
  const [{ data: programs }, { data: batches }, { data: feeHeads }] = await Promise.all([
    admin.from("programs").select("id, code, name, level, duration_semesters, description, image_url, eligibility_criteria, fee_structure").eq("active", true).order("code"),
    admin.from("batches").select("program_id, intake_label, start_date").neq("status", "completed").order("start_date"),
    admin.from("fee_heads").select("program_id, name, amount, instalment_no, due_days"),
  ]);
  const list = programs ?? [];
  const highlights = [
    { icon: Clock, t: "15 minutes", d: "Save & resume anytime" },
    { icon: Smartphone, t: "OTP verified", d: "Email + mobile + Aadhaar" },
    { icon: ShieldCheck, t: "Secure", d: "Data stays in India" },
    { icon: Wallet, t: "Pay later", d: "Fee only after shortlisting" },
  ];
  return (
    <PublicShell>
      {/* Hero */}
      <section className="relative mb-8 overflow-hidden rounded-3xl ssu-gradient text-white">
        <Image src="/brand/ssu-iconic-building-wide.webp" alt="" fill sizes="100vw" className="object-cover opacity-25 decorative" priority />
        <div className="relative grid gap-6 p-6 md:grid-cols-[1fr_auto] md:p-10">
          <div>
            <h1 className="font-display text-3xl font-semibold md:text-4xl">Apply for an online degree</h1>
            <p className="mt-2 max-w-xl text-white/85">Choose a programme, verify your identity, upload documents and submit — all online. No campus visit needed.</p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {highlights.map((h) => (
                <div key={h.t} className="rounded-xl bg-white/10 p-3 ring-1 ring-white/20"><h.icon className="h-5 w-5 text-gold-light" /><div className="mt-1 text-sm font-semibold">{h.t}</div><div className="text-xs text-white/75">{h.d}</div></div>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2 md:w-56 md:justify-center">
            <Button asChild variant="gold" size="lg"><Link href="/apply/resume"><RotateCcw /> Resume draft</Link></Button>
            <Button asChild variant="outline" size="lg" className="border-white/40 bg-white/10 text-white hover:bg-white/20"><Link href="/apply/status"><Search /> Track application</Link></Button>
          </div>
        </div>
      </section>

      <div className="mb-8 overflow-x-auto rounded-2xl border bg-card p-4"><Steps steps={[...APPLICATION_STEPS]} current={-1} /></div>

      <h2 className="font-display text-2xl font-semibold">Choose a programme</h2>
      <p className="mb-5 text-sm text-muted-foreground">Tap a programme to start. Eligibility and first-instalment fee are shown on each card.</p>
      {list.length === 0 ? (
        <EmptyState icon={GraduationCap} title="Admissions are not open right now" description="Programmes will appear here as soon as the next intake opens." />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => {
            const open = (batches ?? []).filter((b) => b.program_id === p.id);
            const fee = firstInstalment(p.fee_structure, (feeHeads ?? []).filter((f) => f.program_id === p.id));
            return (
              <Link key={p.id} href={`/apply/${p.code}`} className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="relative h-40 ssu-gradient">
                  <Image src={p.image_url ?? "/brand/ssu-iconic-building-wide.webp"} alt="" fill sizes="(max-width:768px) 100vw, 33vw" className="object-cover opacity-70 transition-transform group-hover:scale-105 decorative" />
                  <div className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-maroon">{p.level} · {p.duration_semesters} semesters</div>
                  <div className="absolute bottom-3 left-4 font-display text-3xl font-semibold text-white drop-shadow">Online {p.code}</div>
                </div>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="font-semibold">{p.name}</div>
                  <div className="flex items-start gap-2 text-xs text-muted-foreground"><GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{eligibilitySummary(p.eligibility_criteria, p.level)}</div>
                  <div className="mt-auto flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full bg-sand px-2 py-0.5 font-semibold text-maroon"><CalendarDays className="h-3.5 w-3.5" />{open.length ? `${open[0].intake_label}${open.length > 1 ? ` +${open.length - 1}` : ""}` : "Intake TBA"}</span>
                    {fee ? <span className="inline-flex items-center gap-1 rounded-full bg-gold/20 px-2 py-0.5 font-semibold text-ink"><Wallet className="h-3.5 w-3.5" />{inr(fee.amount)} first instalment</span> : null}
                    <ArrowRight className="ml-auto h-5 w-5 text-gold transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </PublicShell>
  );
}
