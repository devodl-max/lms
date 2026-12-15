import Link from "next/link";
import Image from "next/image";
import { Layers, Plus, Building2, Users, BookOpen, ArrowRight } from "lucide-react";
import { PageHeader, EmptyState, StatCard } from "@/components/ui/blocks";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { inr } from "@/lib/utils";
import { adminCtx, parseFeeStructure } from "../_components/p1-lib";

export const dynamic = "force-dynamic";

export default async function ProgramsPage() {
  const { db } = await adminCtx();
  const [{ data: programs }, { data: batches }, { data: enrolments }, { data: subjects }] = await Promise.all([
    db.from("programs").select("id, code, name, level, duration_semesters, total_credits, fee_structure, active, image_url").order("code"),
    db.from("batches").select("program_id, status"),
    db.from("enrolments").select("program_id").in("status", ["ENROLLED", "ACTIVE", "EXAM_REGISTERED", "RESULT_DECLARED", "PROMOTED", "BACKLOG"]),
    db.from("subjects").select("program_id"),
  ]);
  const count = (rows: { program_id: string | null }[] | null, id: string) => (rows ?? []).filter((r) => r.program_id === id).length;
  const list = programs ?? [];
  const totalStudents = enrolments?.length ?? 0;
  const images = ["/brand/ssu-iconic-building-wide.webp", "/brand/ssu-iconic-building-wide.webp", "/brand/ssu-iconic-building-wide.webp", "/brand/ssu-iconic-building-wide.webp"];

  return (
    <div>
      <PageHeader title="Programs" subtitle="Program builder: details, semesters, fees, rules, certificate template and the full curriculum tree." icon={Layers} image="/brand/ssu-iconic-building-wide.webp"
        actions={<Button asChild variant="gold"><Link href="/admin/programs/new"><Plus /> New program</Link></Button>} />

      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Programs" value={list.length} icon={Layers} hint={`${list.filter((p) => p.active).length} active`} />
        <StatCard label="Batches" value={batches?.length ?? 0} icon={Building2} hint={`${(batches ?? []).filter((b) => b.status === "running").length} running`} tone="gold" />
        <StatCard label="Students" value={totalStudents} icon={Users} tone="green" />
      </div>

      {list.length === 0 ? (
        <EmptyState icon={Layers} title="No programs yet" description="Create your first program; semesters are generated automatically from its duration." action={<Button asChild variant="gold"><Link href="/admin/programs/new"><Plus /> New program</Link></Button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p, i) => {
            const fs = parseFeeStructure(p.fee_structure);
            return (
              <Link key={p.id} href={`/admin/programs/${p.id}`} className="group relative overflow-hidden rounded-2xl border bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg">
                <div className="relative h-28 bg-gradient-to-br from-maroon-dark to-maroon">
                  <Image src={p.image_url || images[i % images.length]} alt="" fill sizes="33vw" className="object-cover opacity-50 transition-transform group-hover:scale-105 decorative" />
                  <div className="absolute bottom-3 left-4 rounded-lg bg-white/90 px-2 py-1 font-display text-lg font-bold text-maroon">{p.code}</div>
                  <div className="absolute right-3 top-3 flex gap-1">
                    <Badge variant="gold">{p.level}</Badge>
                    {!p.active ? <Badge variant="muted">Inactive</Badge> : null}
                  </div>
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate font-semibold">{p.name}</div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" />
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">{p.duration_semesters} semesters · {p.total_credits} credits · {inr(fs.total)}</div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-muted p-2"><div className="flex items-center justify-center gap-1 font-bold"><Building2 className="h-3 w-3" />{count(batches, p.id)}</div><div className="text-muted-foreground">batches</div></div>
                    <div className="rounded-lg bg-muted p-2"><div className="flex items-center justify-center gap-1 font-bold"><Users className="h-3 w-3" />{count(enrolments, p.id)}</div><div className="text-muted-foreground">students</div></div>
                    <div className="rounded-lg bg-muted p-2"><div className="flex items-center justify-center gap-1 font-bold"><BookOpen className="h-3 w-3" />{count(subjects, p.id)}</div><div className="text-muted-foreground">subjects</div></div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
