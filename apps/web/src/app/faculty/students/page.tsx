import type { Metadata } from "next";
import Link from "next/link";
import { Users, AlertTriangle, UserX, Search, GraduationCap } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/badge";
import { Tile } from "@/components/viz";
import { requireFaculty } from "@/lib/faculty/guard";
import { myRoster } from "@/lib/faculty/roster";
import { cn, fromNow } from "@/lib/utils";

export const metadata: Metadata = { title: "My students" };
export const dynamic = "force-dynamic";
const DAY = 86_400_000;

/** Pick a programme first, then see its learners; open anyone for their full dashboard. */
export default async function FacultyStudentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireFaculty();
  const sp = await searchParams;
  const { programs, rows } = await myRoster();
  const program = typeof sp.program === "string" && programs.some((p) => p.id === sp.program) ? sp.program : programs.length === 1 ? programs[0].id : null;
  const risky = sp.risk === "1", away = sp.away === "1";
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const now = Date.now();
  const inProg = rows.filter((r) => !program || r.programId === program);
  const isAway = (r: (typeof rows)[number]) => !r.lastLogin || now - Date.parse(r.lastLogin) > 7 * DAY;
  const list = inProg.filter((r) => (!risky || r.risk.level !== "low") && (!away || isAway(r)) && (!q || r.name.toLowerCase().includes(q) || r.enrolmentNo.toLowerCase().includes(q)));
  const href = (o: Record<string, string | null>) => { const u = new URLSearchParams(); const m = { program, risk: risky ? "1" : null, away: away ? "1" : null, q: q || null, ...o }; for (const [k, v] of Object.entries(m)) if (v) u.set(k, v); return `/faculty/students?${u}`; };
  return (
    <div>
      <PageHeader title="My students" subtitle="Choose a programme, then open any learner for their full picture." icon={Users} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Students" }]} />
      {!programs.length ? <EmptyState icon={Users} title="No subjects assigned yet" /> : (
        <>
          <nav aria-label="Programme" className="mb-5 flex flex-wrap gap-2" data-testid="program-picker">
            {programs.map((p) => (
              <Link key={p.id} href={href({ program: p.id })} aria-current={program === p.id ? "page" : undefined} className={cn("flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm transition", program === p.id ? "border-primary bg-primary text-primary-foreground shadow" : "bg-card hover:border-primary/50")}>
                <GraduationCap className="h-4 w-4" aria-hidden /><b>{p.code}</b><span className="opacity-80">{p.students} learners · {p.subjects.length} subject{p.subjects.length > 1 ? "s" : ""}</span>
              </Link>
            ))}
          </nav>
          {!program ? <EmptyState icon={GraduationCap} title="Pick a programme above" description="Your subjects and learners appear programme by programme." /> : (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Tile icon={Users} value={inProg.length} label="Learners" tone={2} href={href({ risk: null, away: null })} />
                <Tile icon={AlertTriangle} value={inProg.filter((r) => r.risk.level !== "low").length} label="Need attention" tone={1} href={href({ risk: "1", away: null })} testId="tile-risk" />
                <Tile icon={UserX} value={inProg.filter(isAway).length} label="Away 7+ days" tone={3} href={href({ away: "1", risk: null })} />
                <Tile icon={GraduationCap} value={programs.find((p) => p.id === program)!.subjects.map((s) => s.code).join(", ")} label="Your subjects here" tone={4} />
              </div>
              <form className="mb-3 flex gap-2" action="/faculty/students"><input type="hidden" name="program" value={program} />{risky ? <input type="hidden" name="risk" value="1" /> : null}<div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input name="q" defaultValue={q} placeholder="Search by name or enrolment no." className="pl-9" aria-label="Search learners" /></div></form>
              {!list.length ? <EmptyState icon={Users} title="No learners match" /> : (
                <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3" data-testid="roster">
                  {list.map((r) => (
                    <li key={r.id}><Link href={`/faculty/students/${r.id}`} className="ssu-card flex items-center gap-3 p-3 transition hover:-translate-y-0.5 hover:shadow-md">
                      <Avatar name={r.name} size="sm" />
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.name}</span><span className="block truncate text-xs text-muted-foreground">{r.enrolmentNo} · {r.batch} · Sem {r.semester}</span>
                        <span className="mt-0.5 flex gap-3 text-[11px] text-muted-foreground"><span>Classes {r.attendance ?? "–"}{r.attendance !== null ? "%" : ""}</span><span>Quiz {r.quizAvg ?? "–"}{r.quizAvg !== null ? "%" : ""}</span><span>{r.lastLogin ? `Seen ${fromNow(r.lastLogin)}` : "Never signed in"}</span></span></span>
                      {r.risk.level !== "low" ? <StatusBadge status={r.risk.level === "high" ? "high risk" : "medium risk"} /> : null}
                    </Link></li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
