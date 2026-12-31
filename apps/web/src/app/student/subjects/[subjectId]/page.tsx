import Link from "next/link";
import type { DirectoryRow } from "@/lib/directory";
import { notFound } from "next/navigation";
import { BookOpen, Lock, CheckCircle2, PlayCircle, FileText, ListChecks, ClipboardList, MessageSquare, Plus, Sparkles, Gauge, NotebookPen, Star, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState, LinkButton } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { Avatar, Progress } from "@/components/ui/primitives";
import { cn, fmtDate, fromNow } from "@/lib/utils";
import { getStudentContext, tryAdmin } from "../../_lib/data";
import { ProgressRing } from "../../_components/progress-ring";
import { Countdown } from "../../_components/countdown";
import { ChatPanel } from "../../_components/chat-panel";
import { QuadrantCard, ReadOnlyBanner, Pill } from "../../_components/misc";

/** Pace is shown to the learner in encouraging words; "slow/fast learner" labels stay on staff screens. */
const PACE: Record<string, string> = { fast: "Ahead of your batch", on_track: "On track", slow: "Catching up" };

export default async function SubjectPage({ params }: PageProps<"/student/subjects/[subjectId]">) {
  const { subjectId } = await params;
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const { data: subject } = await supabase.from("subjects").select("*").eq("id", subjectId).maybeSingle();
  if (!subject) notFound();

  const [{ data: modules }, { data: facultyRows }, { data: quizzes }, { data: assignments }, { data: threads }] = await Promise.all([
    supabase.from("modules").select("id, order, title, description").eq("subject_id", subjectId).order("order"),
    supabase.from("subject_faculty").select("faculty_id, batch_id").eq("subject_id", subjectId),
    supabase.from("quizzes").select("id, title, chapter_id, subject_id, attempts_allowed, pass_percent, time_limit_minutes, is_embedded_in_video").eq("published", true).eq("subject_id", subjectId),
    supabase.from("assignments").select("id, title, due_at, peer_review, turnitin_enabled, max_marks").eq("subject_id", subjectId).order("due_at", { ascending: true, nullsFirst: false }),
    supabase.from("forum_threads").select("id, title, reply_count, likes, pinned, updated_at, author_id").eq("subject_id", subjectId).order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(6),
  ]);
  const moduleIds = (modules ?? []).map((m) => m.id);
  const { data: chapterRows } = moduleIds.length ? await supabase.from("chapters").select("id, module_id, order, title, prerequisite_chapter_id, unlock_rule, estimated_hours").in("module_id", moduleIds).order("order") : { data: [] as never[] };
  // Course order is module first, then chapter — "Continue" and the reading list follow it.
  const modOrder = new Map((modules ?? []).map((m) => [m.id, m.order] as const));
  const chapters = [...(chapterRows ?? [])].sort((a, b) => (modOrder.get(a.module_id) ?? 0) - (modOrder.get(b.module_id) ?? 0) || a.order - b.order);
  const chapterPos = new Map(chapters.map((c, i) => [c.id, i] as const));
  const chapterIds = (chapters ?? []).map((c) => c.id);

  const [{ data: items }, { data: progress }, { data: chapterQuizzes }, unlockedList, { data: attempts }, { data: submissions }] = await Promise.all([
    chapterIds.length ? supabase.from("content_items").select("id, chapter_id, type, title, order, is_downloadable, duration_seconds, primary_url, file_ref").in("chapter_id", chapterIds).not("published_at", "is", null).order("order") : Promise.resolve({ data: [] as never[] }),
    supabase.from("content_progress").select("content_item_id, completed, watch_seconds").eq("student_id", user.id),
    chapterIds.length ? supabase.from("quizzes").select("id, title, chapter_id, subject_id, attempts_allowed, pass_percent, time_limit_minutes, is_embedded_in_video").eq("published", true).in("chapter_id", chapterIds) : Promise.resolve({ data: [] as never[] }),
    supabase.rpc("chapters_unlocked", { p_subject_id: subjectId }).then(({ data }) => (data ?? []).map((r) => [r.chapter_id, r.unlocked !== false] as const)),
    supabase.from("quiz_attempts").select("id, quiz_id, score, max_score, passed, submitted_at, question_ids, answers").eq("student_id", user.id).not("submitted_at", "is", null),
    supabase.from("submissions").select("assignment_id, marks, submitted_at, attempt_no").eq("student_id", user.id),
  ]);
  const unlocked = new Map(unlockedList);
  const allQuizzes = [...(quizzes ?? []), ...(chapterQuizzes ?? [])].filter((q, i, arr) => arr.findIndex((x) => x.id === q.id) === i);
  const visibleQuizzes = allQuizzes.filter((q) => !q.is_embedded_in_video);
  const doneSet = new Set((progress ?? []).filter((p) => p.completed).map((p) => p.content_item_id));
  const itemsByChapter = new Map<string, NonNullable<typeof items>>();
  for (const it of items ?? []) itemsByChapter.set(it.chapter_id, [...(itemsByChapter.get(it.chapter_id) ?? []), it]);
  const chapterDone = (id: string) => {
    const its = itemsByChapter.get(id) ?? [];
    return its.length > 0 && its.every((i) => doneSet.has(i.id));
  };
  const total = (items ?? []).length, done = (items ?? []).filter((i) => doneSet.has(i.id)).length;
  const pctv = total ? Math.round((done / total) * 100) : 0;
  const readingItems = (items ?? []).filter((i) => ["pdf", "doc", "ppt", "reading", "link", "scorm", "xapi", "audio"].includes(i.type))
    .sort((a, b) => (chapterPos.get(a.chapter_id) ?? 0) - (chapterPos.get(b.chapter_id) ?? 0) || a.order - b.order);
  const videoCount = (items ?? []).filter((i) => i.type === "video").length;

  // faculty
  const facIds = Array.from(new Set((facultyRows ?? []).sort((a) => (a.batch_id === enrolment?.batch_id ? -1 : 1)).map((f) => f.faculty_id)));
  const { data: faculty } = facIds.length ? await supabase.from("directory").select("id, full_name, photo_url, email").in("id", facIds).overrideTypes<DirectoryRow[], { merge: false }>() : { data: [] as { id: string; full_name: string; photo_url: string | null; email: string | null }[] };
  const primaryFaculty = (faculty ?? [])[0] ?? null;

  // quiz status
  const quizStatus = (qid: string) => {
    const mine = (attempts ?? []).filter((a) => a.quiz_id === qid);
    const best = mine.reduce((b, a) => Math.max(b, a.max_score ? (Number(a.score) / Number(a.max_score)) * 100 : 0), 0);
    return { used: mine.length, passed: mine.some((a) => a.passed), best: Math.round(best) };
  };
  const subStatus = (aid: string, due: string | null) => {
    const mine = (submissions ?? []).filter((s) => s.assignment_id === aid);
    if (!mine.length) return due && new Date(due) < new Date() ? "late" : "due";
    return mine.some((s) => s.marks !== null) ? "graded" : "submitted";
  };

  // Personalised learning path: chapters of wrongly-answered questions in failed attempts + learner velocity
  const subjectQuizIds = new Set(allQuizzes.map((q) => q.id));
  const failed = (attempts ?? []).filter((a) => subjectQuizIds.has(a.quiz_id) && a.passed === false);
  const revise = new Map<string, { title: string; tags: Set<string>; count: number }>();
  const admin = tryAdmin();
  if (admin && failed.length) {
    const qids = Array.from(new Set(failed.flatMap((a) => a.question_ids ?? [])));
    if (qids.length) {
      const { data: qs } = await admin.from("question_bank").select("id, type, answer, chapter_id, tags").in("id", qids);
      const { isCorrect } = await import("../../_lib/quiz");
      for (const a of failed) {
        const ans = (a.answers ?? {}) as Record<string, unknown>;
        for (const q of qs ?? []) {
          if (!(a.question_ids ?? []).includes(q.id)) continue;
          if (isCorrect(q.type, q.answer, ans[q.id]) === false && q.chapter_id) {
            const ch = (chapters ?? []).find((c) => c.id === q.chapter_id);
            if (!ch) continue;
            const cur = revise.get(q.chapter_id) ?? { title: ch.title, tags: new Set<string>(), count: 0 };
            cur.count++;
            (q.tags ?? []).forEach((t) => cur.tags.add(t));
            revise.set(q.chapter_id, cur);
          }
        }
      }
    }
  }
  let velocity: { label: string; completed: number; median: number } | null = null;
  if (enrolment) {
    const { data: vel } = await supabase.rpc("learner_velocity", { p_batch_id: enrolment.batch_id });
    const mine = (vel ?? []).find((v) => v.student_id === user.id);
    if (mine) velocity = { label: mine.label, completed: mine.completed, median: mine.median };
  }
  const nextChapter = (chapters ?? []).find((c) => unlocked.get(c.id) && !chapterDone(c.id));
  const dmRoom = primaryFaculty ? `dm:${[user.id, primaryFaculty.id].sort().join(":")}` : null;

  return (
    <div>
      <PageHeader
        title={subject.name}
        subtitle={`${subject.code} · ${subject.credits} credits · ${(modules ?? []).length} modules · ${chapterIds.length} chapters`}
        icon={BookOpen}
        image={subject.image_url || "/brand/ssu-iconic-building-wide.webp"}
        crumbs={[{ label: "My subjects", href: "/student/subjects" }, { label: subject.code }]}
        actions={
          <div className="flex items-center gap-3 rounded-xl bg-white/15 px-3 py-2">
            <ProgressRing value={pctv} size={52} stroke={6} tone="gold" label={<span className="text-xs text-white">{pctv}%</span>} />
            <div className="text-xs text-white/90"><div className="font-semibold">{done}/{total} items done</div>{nextChapter ? <Link href={`/student/subjects/${subjectId}/chapters/${nextChapter.id}`} className="underline">Continue: {nextChapter.title}</Link> : <span>All caught up</span>}</div>
          </div>
        }
      />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}

      {/* Faculty + learning path strip */}
      <div className="mb-6 grid gap-3 md:grid-cols-3">
        <div className="ssu-card flex items-center gap-3 p-4">
          {primaryFaculty ? <Avatar src={primaryFaculty.photo_url} name={primaryFaculty.full_name} size="lg" /> : <Avatar name="?" size="lg" />}
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Faculty</div>
            <div className="truncate font-semibold">{(faculty ?? []).map((f) => f.full_name).join(", ") || "To be assigned"}</div>
            <div className="mt-1 flex gap-1"><Link href="#discussion" className="text-xs text-primary underline">Chat</Link><span className="text-xs text-muted-foreground">·</span><Link href={`/student/feedback?subject=${subjectId}`} className="text-xs text-primary underline">Rate this subject</Link></div>
          </div>
        </div>
        <div className="ssu-card flex items-center gap-3 p-4 md:col-span-2">
          <div className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl", velocity?.label === "fast" ? "bg-green/10 text-green" : velocity?.label === "slow" ? "bg-gold/20 text-ink" : "bg-primary/10 text-primary")}><Gauge className="h-6 w-6" /></div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Personalised learning path</span>
              {velocity ? (velocity.completed === 0 && velocity.median === 0 ? <Pill tone="maroon" data-testid="pace">Just getting started</Pill> : <Pill tone={velocity.label === "fast" ? "green" : velocity.label === "slow" ? "gold" : "maroon"} data-testid="pace">{PACE[velocity.label] ?? "On track"} · you {velocity.completed} items, batch median {velocity.median}</Pill>) : null}
            </div>
            {revise.size ? (
              <div className="mt-1 flex flex-wrap gap-1.5">
                <span className="text-xs text-muted-foreground">Revise:</span>
                {Array.from(revise.entries()).map(([cid, r]) => (
                  <Link key={cid} href={`/student/subjects/${subjectId}/chapters/${cid}`} className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-xs font-medium hover:bg-gold/20" title={Array.from(r.tags).join(", ")}>
                    <Sparkles className="h-3 w-3" /> {r.title} <span className="text-muted-foreground">({r.count} wrong{r.tags.size ? ` · ${Array.from(r.tags).slice(0, 2).join(", ")}` : ""})</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-0.5 text-xs text-muted-foreground">{nextChapter ? <>Next up: <b>{nextChapter.title}</b>. </> : null}No weak areas detected yet — keep taking chapter quizzes.</p>
            )}
          </div>
        </div>
      </div>

      {/* Four quadrants */}
      <div className="grid gap-4 lg:grid-cols-2">
        <QuadrantCard k="video" count={videoCount}>
          {(modules ?? []).length === 0 ? <EmptyState icon={PlayCircle} title="No lectures yet" className="py-8" /> : null}
          <div className="space-y-3">
            {(modules ?? []).map((m) => (
              <div key={m.id}>
                <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground"><span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">M{m.order}</span> {m.title}</div>
                <ul className="space-y-1">
                  {(chapters ?? []).filter((c) => c.module_id === m.id).map((c) => {
                    const ok = unlocked.get(c.id) ?? true;
                    const dn = chapterDone(c.id);
                    const its = itemsByChapter.get(c.id) ?? [];
                    const vids = its.filter((i) => i.type === "video").length;
                    const row = (
                      <div className={cn("flex items-center gap-3 rounded-xl border px-3 py-2 text-sm", ok ? "bg-card hover:bg-muted/60" : "bg-muted/40 text-muted-foreground")}>
                        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", dn ? "bg-green text-white" : ok ? "bg-primary/10 text-primary" : "bg-muted")}>{dn ? <CheckCircle2 className="h-4 w-4" /> : ok ? <PlayCircle className="h-4 w-4" /> : <Lock className="h-3.5 w-3.5" />}</span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{c.order}. {c.title}</div>
                          <div className="text-[11px] text-muted-foreground">{vids} video{vids === 1 ? "" : "s"} · {its.filter((i) => doneSet.has(i.id)).length}/{its.length} done · ~{c.estimated_hours ?? 2}h</div>
                        </div>
                        {!ok ? <Pill tone="muted"><Lock className="h-3 w-3" /> Locked</Pill> : dn ? <Pill tone="green">Done</Pill> : <ArrowRight className="h-4 w-4 text-muted-foreground" />}
                      </div>
                    );
                    return <li key={c.id}><Link href={`/student/subjects/${subjectId}/chapters/${c.id}`}>{row}</Link></li>;
                  })}
                </ul>
              </div>
            ))}
          </div>
        </QuadrantCard>

        <QuadrantCard k="reading" count={readingItems.length}>
          {readingItems.length === 0 ? <EmptyState icon={FileText} title="No Electronic Learning Material (ELM) yet" className="py-8" /> : (
            <ul className="space-y-1">
              {readingItems.map((it) => {
                const ch = (chapters ?? []).find((c) => c.id === it.chapter_id);
                return (
                  <li key={it.id}>
                    <Link href={`/student/subjects/${subjectId}/chapters/${it.chapter_id}#item-${it.id}`} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2 text-sm hover:bg-muted/60">
                      <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg bg-gold/20 px-1.5 text-[10px] font-bold uppercase text-ink">{it.type === "reading" ? "Notes" : it.type}</span>
                      <div className="min-w-0 flex-1"><div className="truncate font-medium">{it.title}</div><div className="truncate text-[11px] text-muted-foreground">{ch?.title}</div></div>
                      {doneSet.has(it.id) ? <CheckCircle2 className="h-4 w-4 text-green" /> : null}
                      
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </QuadrantCard>

        <QuadrantCard k="assessment" count={visibleQuizzes.length + (assignments ?? []).length}>
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-muted-foreground"><ListChecks className="h-3.5 w-3.5" /> Quizzes</div>
              {visibleQuizzes.length === 0 ? <p className="text-xs text-muted-foreground">No quizzes published yet.</p> : (
                <ul className="space-y-1">
                  {visibleQuizzes.map((q) => {
                    const st = quizStatus(q.id);
                    const ch = (chapters ?? []).find((c) => c.id === q.chapter_id);
                    const locked = q.chapter_id ? !(unlocked.get(q.chapter_id) ?? true) : false;
                    return (
                      <li key={q.id}>
                        <Link href={locked ? `/student/subjects/${subjectId}/chapters/${q.chapter_id}` : `/student/quizzes/${q.id}`} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2 text-sm hover:bg-muted/60">
                          <div className="min-w-0 flex-1"><div className="truncate font-medium">{q.title}</div><div className="text-[11px] text-muted-foreground">{ch?.title ?? "Subject quiz"} · pass {q.pass_percent}% · {st.used}/{q.attempts_allowed} attempts</div></div>
                          {locked ? <Pill><Lock className="h-3 w-3" /> Locked</Pill> : st.passed ? <Pill tone="green"><CheckCircle2 className="h-3 w-3" /> Passed {st.best}%</Pill> : st.used ? <Pill tone="red">Best {st.best}%</Pill> : <Pill tone="maroon">Start</Pill>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-muted-foreground"><ClipboardList className="h-3.5 w-3.5" /> Assignments</div>
              {(assignments ?? []).length === 0 ? <p className="text-xs text-muted-foreground">No assignments yet.</p> : (
                <ul className="space-y-1">
                  {(assignments ?? []).map((a) => {
                    const st = subStatus(a.id, a.due_at);
                    return (
                      <li key={a.id}>
                        <Link href={`/student/assignments/${a.id}`} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2 text-sm hover:bg-muted/60">
                          <div className="min-w-0 flex-1"><div className="truncate font-medium">{a.title}</div><div className="text-[11px] text-muted-foreground">{a.max_marks} marks{a.peer_review ? " · peer review" : ""}{a.due_at ? ` · due ${fmtDate(a.due_at)}` : ""}</div></div>
                          {st === "graded" ? <Pill tone="green">Graded</Pill> : st === "submitted" ? <Pill tone="maroon">Submitted</Pill> : a.due_at ? <Countdown to={a.due_at} /> : <Pill>Open</Pill>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </QuadrantCard>

        <QuadrantCard k="discussion" count={(threads ?? []).length} actions={<LinkButton href={`/student/forums?subject=${subjectId}&new=1`} size="sm" variant="outline" className="ml-2"><Plus /> Thread</LinkButton>}>
          <div id="discussion" className="space-y-3">
            {(threads ?? []).length === 0 ? <p className="text-xs text-muted-foreground">No discussions yet. Start the first thread!</p> : (
              <ul className="space-y-1">
                {(threads ?? []).map((t) => (
                  <li key={t.id}>
                    <Link href={`/student/forums/${t.id}`} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2 text-sm hover:bg-muted/60">
                      {t.pinned ? <Star className="h-4 w-4 shrink-0 fill-gold text-gold" /> : <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" />}
                      <div className="min-w-0 flex-1"><div className="truncate font-medium">{t.title}</div><div className="text-[11px] text-muted-foreground">{t.reply_count} replies · {t.likes} likes · {fromNow(t.updated_at)}</div></div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <LinkButton href={`/student/forums?subject=${subjectId}`} size="sm" variant="ghost">All threads <ArrowRight /></LinkButton>
              <LinkButton href={`/student/journal?subject=${subjectId}`} size="sm" variant="ghost"><NotebookPen /> Reflective journal</LinkButton>
            </div>
            {dmRoom && primaryFaculty ? (
              <ChatPanel room={dmRoom} me={{ id: user.id, name: user.full_name, photo: user.photo_url }} title={`Faculty chat · ${primaryFaculty.full_name}`} facultyIds={[primaryFaculty.id]} readOnly={readOnly} height="h-[300px]" />
            ) : (
              <p className="text-xs text-muted-foreground">Faculty chat opens once a faculty member is assigned.</p>
            )}
          </div>
        </QuadrantCard>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">Four-quadrant course (UGC)</Badge>
        <span>Overall progress</span><Progress value={pctv} className="h-1.5 w-40" tone="green" /><span>{pctv}%</span>
      </div>
    </div>
  );
}
