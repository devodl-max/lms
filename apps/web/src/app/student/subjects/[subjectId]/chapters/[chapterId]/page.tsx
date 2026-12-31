import Link from "next/link";
import { notFound } from "next/navigation";
import { Video, Lock, PlayCircle, FileText, ExternalLink, ListChecks, ArrowRight, ArrowLeft, Flag, CheckCircle2, BookOpen, Unlock, Headphones, Download, MessageSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/auth";
import { PageHeader, EmptyState, LinkButton } from "@/components/ui/blocks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea, Field } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { fmtDate } from "@/lib/utils";
import { renderMarkdown } from "@/lib/markdown";
import { getStudentContext, subjectFacultyIds, asArray } from "../../../../_lib/data";
import { VideoPlayer, type Checkpoint, type VideoIndexEntry } from "@/components/player/video-player";
import { ChatPanel } from "../../../../_components/chat-panel";
import { SubmitButton } from "../../../../_components/submit-button";
import { MarkDone } from "../../../../_components/mark-done";
import { JoinButton } from "../../../../_components/join-button";
import { ReadOnlyBanner, Pill, QUADRANTS } from "../../../../_components/misc";
import { requestUnlock, reportProblem, embeddedQuizQuestions } from "../../../actions";
import { sendDoubt } from "../../../doubt-actions";
import { ProtectedPdfViewer, ReadInPortal } from "@/components/protected-pdf-viewer";
import { mediaUrl, proxiedSource, isDriveUrl } from "@/lib/content/media";
import { recordingHref } from "@/lib/content/recording";
import { doubtRoom } from "@/lib/chat/threads";

/** "Unit 3: Forest Resources" -> "Unit 3"; other chapters keep "Chapter n". */
const crumbLabel = (title: string, order: number) => title.match(/^(unit\s*\d+)/i)?.[1] ?? `Chapter ${order}`;
const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${m} min`);

const UNLOCK_TEXT: Record<string, string> = {
  prev_quiz_passed: "Pass the end-of-chapter quiz of the previous chapter (or complete its content when it has no quiz).",
  prev_content_completed: "Complete every content item of the previous chapter.",
  none: "This chapter is open.",
};

export default async function ChapterPage({ params, searchParams }: PageProps<"/student/subjects/[subjectId]/chapters/[chapterId]">) {
  const { subjectId, chapterId } = await params;
  const sp = await searchParams;
  const { user, enrolment, readOnly } = await getStudentContext();
  const supabase = await createClient();
  const [{ data: chapter }, { data: subject }] = await Promise.all([
    supabase.from("chapters").select("*").eq("id", chapterId).maybeSingle(),
    supabase.from("subjects").select("id, code, name").eq("id", subjectId).maybeSingle(),
  ]);
  if (!chapter || !subject) notFound();
  const { data: module } = await supabase.from("modules").select("id, title, order, subject_id").eq("id", chapter.module_id).maybeSingle();
  if (!module || module.subject_id !== subjectId) notFound();

  const { data: unlockedRaw } = await supabase.rpc("chapter_unlocked", { p_chapter_id: chapterId });
  const unlocked = unlockedRaw !== false;

  // Neighbouring chapters (within module, then next module)
  const { data: modules } = await supabase.from("modules").select("id, order").eq("subject_id", subjectId).order("order");
  const { data: allChapters } = await supabase.from("chapters").select("id, module_id, order, title, prerequisite_chapter_id, unlock_rule").in("module_id", (modules ?? []).map((m) => m.id)).order("order");
  const modOrder = new Map((modules ?? []).map((m) => [m.id, m.order] as const));
  const ordered = (allChapters ?? []).sort((a, b) => (modOrder.get(a.module_id) ?? 0) - (modOrder.get(b.module_id) ?? 0) || a.order - b.order);
  const idx = ordered.findIndex((c) => c.id === chapterId);
  const prev = idx > 0 ? ordered[idx - 1] : null;
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null;
  const { data: nextUnlockedRaw } = next ? await supabase.rpc("chapter_unlocked", { p_chapter_id: next.id }) : { data: false };
  const prereq = chapter.prerequisite_chapter_id ? ordered.find((c) => c.id === chapter.prerequisite_chapter_id) : null;
  const rule = ((chapter.unlock_rule ?? {}) as { type?: string }).type ?? "prev_quiz_passed";

  if (!unlocked) {
    return (
      <div>
        <PageHeader title={chapter.title} subtitle={`${subject.code} · Module ${module.order}: ${module.title}`} icon={Lock} crumbs={[{ label: "My subjects", href: "/student/subjects" }, { label: subject.code, href: `/student/subjects/${subjectId}` }, { label: crumbLabel(chapter.title, chapter.order) }]} />
        <EmptyState
          icon={Lock}
          title="This chapter is locked"
          description={`Unlock rule: ${UNLOCK_TEXT[rule] ?? UNLOCK_TEXT.prev_quiz_passed}${prereq ? ` Prerequisite: "${prereq.title}".` : ""}`}
          action={
            <div className="flex flex-col items-center gap-3">
              {prereq ? <LinkButton href={`/student/subjects/${subjectId}/chapters/${prereq.id}`} className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-center leading-snug"><ArrowLeft /> <span className="min-w-0">Go to {prereq.title}</span></LinkButton> : null}
              {!readOnly ? (
                <form action={requestUnlock} className="w-full max-w-sm space-y-2 rounded-xl border bg-card p-3 text-left">
                  <input type="hidden" name="chapter_id" value={chapterId} />
                  <input type="hidden" name="subject_id" value={subjectId} />
                  <Field label="Ask faculty to unlock" hint="Your faculty can override the rule for you.">
                    <Textarea name="reason" placeholder="Why do you need early access?" rows={2} maxLength={500} />
                  </Field>
                  <SubmitButton variant="outline" size="sm" className="w-full"><Unlock /> Send request</SubmitButton>
                </form>
              ) : null}
            </div>
          }
        />
      </div>
    );
  }

  const [{ data: items }, { data: progress }, { data: quizzes }] = await Promise.all([
    supabase.from("content_items").select("*").eq("chapter_id", chapterId).not("published_at", "is", null).order("order"),
    supabase.from("content_progress").select("content_item_id, completed, last_position, watch_seconds").eq("student_id", user.id),
    supabase.from("quizzes").select("id, title, attempts_allowed, pass_percent, time_limit_minutes, is_embedded_in_video, video_timestamp, content_item_id, quiz_type").eq("chapter_id", chapterId).eq("published", true),
  ]);
  const videos = (items ?? []).filter((i) => i.type === "video");
  const selectedId = typeof sp.item === "string" ? sp.item : undefined;
  const video = videos.find((v) => v.id === selectedId) ?? videos[0] ?? null;
  const totalVideoMin = Math.round(videos.reduce((t, v) => t + (v.duration_seconds ?? 0), 0) / 60);
  const unitWord = /^unit\b/i.test(chapter.title) ? "unit" : "chapter";
  const files = (items ?? []).filter((i) => ["pdf", "doc", "ppt", "link", "scorm", "xapi", "audio"].includes(i.type));
  const readings = (items ?? []).filter((i) => i.type === "reading");
  const progMap = new Map((progress ?? []).map((p) => [p.content_item_id, p] as const));
  const endQuizzes = (quizzes ?? []).filter((q) => !q.is_embedded_in_video && q.quiz_type === "chapter_end");
  const practiceQuizzes = (quizzes ?? []).filter((q) => !q.is_embedded_in_video && q.quiz_type !== "chapter_end");
  const chapterItems = items ?? [];
  const chapterDoneCount = chapterItems.filter((i) => progMap.get(i.id)?.completed).length;
  const embedded = (quizzes ?? []).filter((q) => q.is_embedded_in_video && (!q.content_item_id || q.content_item_id === video?.id) && q.video_timestamp !== null);
  const { data: attempts } = endQuizzes.length ? await supabase.from("quiz_attempts").select("quiz_id, passed, score, max_score").eq("student_id", user.id).in("quiz_id", endQuizzes.map((q) => q.id)).not("submitted_at", "is", null) : { data: [] as never[] };
  const facultyIds = await subjectFacultyIds(subjectId, enrolment?.batch_id);

  // No-download policy: files are read in the portal through /api/content/media/<id>; their source link is never sent.
  const watermark = `${user.full_name} · ${user.email ?? ""} · ${new Date().toLocaleDateString("en-IN")}`;
  const videoSrc = video ? (proxiedSource(video) ? mediaUrl(video.id) : video.primary_url) : null;
  const backupSrc = video?.backup_url && !isDriveUrl(video.backup_url) ? video.backup_url : null;

  // in-video checkpoints with questions (service role; answers stripped)
  const cpQuestions = await embeddedQuizQuestions(embedded.map((q) => q.id));
  const checkpoints: Checkpoint[] = embedded.map((q) => ({ quizId: q.id, timestamp: Number(q.video_timestamp ?? 0), title: q.title, questions: cpQuestions[q.id] ?? [] })).filter((c) => c.questions.length > 0);
  const videoIndex = asArray<VideoIndexEntry>(video?.video_index).filter((v) => typeof v?.t === "number" && typeof v?.label === "string").sort((a, b) => a.t - b.t);
  let audioUrl: string | null = null;
  if (video?.primary_url) {
    try {
      const { adapters } = (await import("@ssu/adapters")) as unknown as { adapters?: { video?: { getPlaybackUrl?: (id: string, o?: { audioOnly?: boolean }) => Promise<{ audio?: string }> } } };
      const vid = video.primary_url.match(/\/([A-Za-z0-9_-]{8,})(?:\/|\.m3u8|$)/)?.[1];
      if (adapters?.video?.getPlaybackUrl && vid && !/^https?:\/\/(www\.)?(youtube|youtu|vimeo)/.test(video.primary_url)) {
        const pb = await adapters.video.getPlaybackUrl(vid, { audioOnly: true });
        audioUrl = pb?.audio ?? null;
      }
    } catch {
      audioUrl = null;
    }
  }
  // Say exactly what unlocks the next chapter instead of "when the rule is met".
  const nextRule = next ? (((next.unlock_rule ?? {}) as { type?: string }).type ?? "prev_quiz_passed") : null;
  const nextNeedsThis = next?.prerequisite_chapter_id === chapterId;
  const unlockHint = !next || !nextNeedsThis
    ? `${next?.title ?? "The next chapter"} opens on its own schedule.`
    : nextRule === "prev_quiz_passed" && endQuizzes.length
      ? `Pass “${endQuizzes[0].title}” (${endQuizzes[0].pass_percent}% or more) to unlock ${next.title}.`
      : `Complete all ${chapterItems.length} items in this chapter (${chapterDoneCount} done) to unlock ${next.title}.`;
  const poster = video?.backup_url?.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/)?.[1];
  await logActivity("content.view", "chapter", chapterId, { subject_id: subjectId, content_item_id: video?.id ?? null });
  // Live classes scheduled for this chapter (this learner's batch only).
  const { data: liveRaw } = await supabase.from("sessions").select("id, title, starts_at, ends_at, join_url, audio_only, recording_url, status, batch_semester:batch_semesters!inner(batch_id)").eq("chapter_id", chapterId).eq("batch_semester.batch_id", enrolment?.batch_id ?? "00000000-0000-0000-0000-000000000000").order("starts_at");
  const liveClasses = (liveRaw ?? []).filter((l) => l.status !== "cancelled" && new Date(l.ends_at).getTime() > Date.now() - 2 * 86_400_000);

  return (
    <div>
      <PageHeader
        title={chapter.title}
        subtitle={`${subject.code} · Module ${module.order}: ${module.title} · ~${chapter.estimated_hours ?? 2}h · ${chapterDoneCount} of ${chapterItems.length} items done`}
        icon={PlayCircle}
        crumbs={[{ label: "My subjects", href: "/student/subjects" }, { label: subject.code, href: `/student/subjects/${subjectId}` }, { label: crumbLabel(chapter.title, chapter.order) }]}
        actions={<div className="flex gap-2">{prev ? <LinkButton href={`/student/subjects/${subjectId}/chapters/${prev.id}`} variant="outline" size="sm" className="border-white/40 bg-white/10 text-white hover:bg-white/20"><ArrowLeft /> Prev</LinkButton> : null}{next ? <LinkButton href={nextUnlockedRaw !== false ? `/student/subjects/${subjectId}/chapters/${next.id}` : "#"} variant={nextUnlockedRaw !== false ? "gold" : "outline"} size="sm" className={nextUnlockedRaw === false ? "pointer-events-none opacity-60 border-white/40 bg-white/10 text-white" : ""}>{nextUnlockedRaw !== false ? <>Next <ArrowRight /></> : <><Lock /> Next locked</>}</LinkButton> : null}</div>}
      />
      {readOnly ? <ReadOnlyBanner status={enrolment?.status} /> : null}

      {liveClasses.length ? (
        <Card className="mb-6" data-testid="chapter-live-class">
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Video className="h-4 w-4 text-primary" /> Live class for this chapter</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {liveClasses.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                  <div><div className="font-medium">{l.title}</div><div className="text-xs text-muted-foreground">{new Date(l.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST · {Math.round((Date.parse(l.ends_at) - Date.parse(l.starts_at)) / 60000)} min</div></div>
                  <JoinButton startsAt={l.starts_at} endsAt={l.ends_at} joinUrl={l.join_url} audioOnly={l.audio_only} recordingUrl={recordingHref(l.id, l.recording_url)} status={l.status} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* Video + faculty chat */}
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={`flex h-7 w-7 items-center justify-center rounded-lg text-white ${QUADRANTS.video.color}`}><PlayCircle className="h-4 w-4" /></span>
            <span className="font-display font-semibold">{QUADRANTS.video.title}</span>
            {video ? <span className="truncate text-sm text-muted-foreground">· {video.title}</span> : null}
            {video?.duration_seconds ? <Pill>{Math.round(video.duration_seconds / 60)} min</Pill> : null}
            {audioUrl ? <Pill tone="gold"><Headphones className="h-3 w-3" /> Audio stream available</Pill> : null}
          </div>
          {video ? (
            <VideoPlayer
              key={video.id}
              contentItemId={video.id}
              primaryUrl={videoSrc}
              backupUrl={backupSrc}
              subtitlesUrl={video.subtitles_vtt ? `/api/content/subtitles/${video.id}` : null}
              audioUrl={audioUrl}
              poster={poster ? `https://img.youtube.com/vi/${poster}/hqdefault.jpg` : null}
              videoIndex={videoIndex}
              checkpoints={checkpoints}
              initialPosition={progMap.get(video.id)?.last_position ?? 0}
              initialWatched={progMap.get(video.id)?.watch_seconds ?? 0}
              initialCompleted={Boolean(progMap.get(video.id)?.completed)}
              durationSeconds={video.duration_seconds}
              readOnly={readOnly}
            />
          ) : (
            <EmptyState icon={PlayCircle} title="No video in this chapter" description="Use the Electronic Learning Material (ELM) below." className="py-8" />
          )}
          {video?.transcript?.trim() ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card px-3 py-2 text-sm">
              <span className="text-muted-foreground">{video.subtitles_vtt ? "Subtitles are available in the player (CC)." : "A transcript of this video is available."}</span>
              <a href={`/api/content/transcript/${video.id}`} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" data-testid="transcript-download"><Download className="h-4 w-4" /> Download transcript</a>
            </div>
          ) : null}
          {videos.length > 1 ? (
            <div className="mt-3 rounded-2xl border bg-card" data-testid="lecture-playlist">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-sm">
                <span className="font-semibold">Lectures in this {unitWord} · {videos.length}</span>
                <span className="text-xs text-muted-foreground">{videos.filter((v) => progMap.get(v.id)?.completed).length} of {videos.length} watched{totalVideoMin ? ` · ${fmtMinutes(totalVideoMin)} in all` : ""}</span>
              </div>
              <ol className="max-h-80 divide-y overflow-y-auto">
                {videos.map((v, i) => {
                  const pr = progMap.get(v.id);
                  const current = v.id === video?.id;
                  const pctWatched = v.duration_seconds && pr?.watch_seconds ? Math.min(100, Math.round((pr.watch_seconds / v.duration_seconds) * 100)) : 0;
                  return (
                    <li key={v.id}>
                      <Link href={`?item=${v.id}`} aria-current={current ? "true" : undefined} className={`flex items-center gap-3 px-3 py-2 text-sm hover:bg-muted/60 ${current ? "bg-primary/5" : ""}`}>
                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${pr?.completed ? "bg-green text-white" : current ? "bg-primary text-white" : "bg-muted text-muted-foreground"}`}>{pr?.completed ? <CheckCircle2 className="h-4 w-4" /> : i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <div className={`line-clamp-2 ${current ? "font-semibold text-primary" : "font-medium"}`}>{v.title}</div>
                          {pctWatched > 0 && !pr?.completed ? <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${pctWatched}%` }} /></div> : null}
                        </div>
                        {current ? <Pill tone="maroon">Playing</Pill> : null}
                        {v.duration_seconds ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{fmtMinutes(Math.round(v.duration_seconds / 60))}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
        </div>
        <div>
          <div className="mb-2 flex items-center gap-2"><span className={`flex h-7 w-7 items-center justify-center rounded-lg text-white ${QUADRANTS.discussion.color}`}><ListChecks className="h-4 w-4" /></span><span className="font-display font-semibold">Ask your faculty</span></div>
          {video ? <ChatPanel room={doubtRoom(video.id, user.id)} me={{ id: user.id, name: user.full_name, photo: user.photo_url }} title="Your doubts on this video" facultyIds={facultyIds} readOnly={readOnly} height="h-[460px]" sendAction={sendDoubt.bind(null, video.id)} placeholder="Type your doubt…" emptyText="Ask a doubt about this video. Only you and your faculty can see this conversation." note="Private: your faculty sees your name, batch, subject and chapter with each doubt." /> : <p className="text-sm text-muted-foreground">Doubts are asked on a video.</p>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Notes / PDFs */}
        <Card className={`border ${QUADRANTS.reading.border}`}>
          <CardHeader className={`rounded-t-2xl ${QUADRANTS.reading.bg}`}><CardTitle className="flex items-center gap-2 text-base"><BookOpen className="h-4 w-4" /> {QUADRANTS.reading.title}</CardTitle></CardHeader>
          <CardContent className="space-y-3 pt-4">
            {files.length === 0 && readings.length === 0 && !video?.transcript ? <p className="text-sm text-muted-foreground">No notes for this chapter yet.</p> : null}
            {files.map((f) => {
              const inPortal = proxiedSource(f);
              return (
                <div key={f.id} id={`item-${f.id}`} className="rounded-xl border bg-card p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gold/20 text-[10px] font-bold uppercase">{f.type}</span>
                    <div className="min-w-[10rem] flex-1"><div className="line-clamp-2 text-sm font-medium">{f.title}{progMap.get(f.id)?.completed ? <CheckCircle2 className="ml-1 inline h-4 w-4 text-green" aria-label="Done" /> : null}</div><div className="text-[11px] text-muted-foreground">v{f.version} · {fmtDate(f.published_at)}</div></div>
                    <MarkDone contentItemId={f.id} initial={Boolean(progMap.get(f.id)?.completed)} readOnly={readOnly} />
                  </div>
                  <div className="mt-2">
                    {f.type === "pdf" && inPortal ? <ReadInPortal src={mediaUrl(f.id)} watermark={watermark} />
                      : f.type === "audio" && inPortal ? <audio controls controlsList="nodownload" preload="none" src={mediaUrl(f.id)} className="w-full" />
                      : f.type === "link" && f.primary_url ? <a href={f.primary_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"><ExternalLink className="h-4 w-4" /> Open external resource</a>
                      : <Badge variant="muted">{f.type === "doc" || f.type === "ppt" ? "Being converted for secure reading" : "Unavailable"}</Badge>}
                  </div>
                </div>
              );
            })}
            {readings.map((r) => (
              <details key={r.id} id={`item-${r.id}`} className="rounded-xl border bg-card p-3" open={readings.length === 1}>
                <summary className="cursor-pointer text-sm font-medium"><FileText className="mr-1 inline h-4 w-4 text-gold" /> {r.title}{progMap.get(r.id)?.completed ? <CheckCircle2 className="ml-1 inline h-4 w-4 text-green" aria-label="Done" /> : null}</summary>
                {r.transcript ? <div className="prose prose-sm mt-2 max-w-none select-none text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(r.transcript) }} /> : r.primary_url && (isDriveUrl(r.primary_url) || /\.pdf(\?|$)/i.test(r.primary_url)) ? <div className="mt-2"><ProtectedPdfViewer src={mediaUrl(r.id)} watermark={watermark} /></div> : r.primary_url ? <a href={r.primary_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"><ExternalLink className="h-4 w-4" /> Open external reading</a> : <div className="mt-2 text-sm text-muted-foreground">—</div>}
                <div className="mt-2 flex justify-end"><MarkDone contentItemId={r.id} initial={Boolean(progMap.get(r.id)?.completed)} readOnly={readOnly} /></div>
              </details>
            ))}
            {video?.transcript ? (
              <details className="rounded-xl border bg-card p-3">
                <summary className="cursor-pointer text-sm font-medium">Transcript of the video <a href={`/api/content/transcript/${video.id}`} className="ml-2 text-xs font-semibold text-primary hover:underline">Download</a></summary>
                <div className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap text-sm text-muted-foreground">{video.transcript}</div>
              </details>
            ) : null}
          </CardContent>
        </Card>

        {/* End-of-chapter quiz + next + report */}
        <div className="space-y-4">
          <Card className={`border ${QUADRANTS.assessment.border}`}>
            <CardHeader className={`rounded-t-2xl ${QUADRANTS.assessment.bg}`}><CardTitle className="flex items-center gap-2 text-base"><ListChecks className="h-4 w-4" /> End-of-chapter quiz <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Mandatory</span></CardTitle></CardHeader>
            <CardContent className="space-y-2 pt-4">
              {endQuizzes.length === 0 ? <p className="text-sm text-muted-foreground">No quiz for this chapter — complete the content to move on.</p> : endQuizzes.map((q) => {
                const mine = (attempts ?? []).filter((a) => a.quiz_id === q.id);
                const passed = mine.some((a) => a.passed);
                const best = mine.reduce((b, a) => Math.max(b, a.max_score ? Math.round((Number(a.score) / Number(a.max_score)) * 100) : 0), 0);
                return (
                  <div key={q.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{q.title}</div><div className="text-[11px] text-muted-foreground">Pass {q.pass_percent}% · {mine.length}/{q.attempts_allowed} attempts{q.time_limit_minutes ? ` · ${q.time_limit_minutes} min` : ""}</div></div>
                    {passed ? <Pill tone="green"><CheckCircle2 className="h-3 w-3" /> Passed {best}%</Pill> : mine.length ? <Pill tone="red">Best {best}%</Pill> : null}
                    <LinkButton href={`/student/quizzes/${q.id}`} size="sm" variant={passed ? "outline" : "default"}>{passed ? "Review" : mine.length ? "Retry" : "Start"}</LinkButton>
                  </div>
                );
              })}
              {practiceQuizzes.length ? (
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-semibold uppercase text-muted-foreground">Other quizzes (do not lock the next chapter)</div>
                  {practiceQuizzes.map((q) => (
                    <div key={q.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{q.title}</div><div className="text-[11px] text-muted-foreground">{q.quiz_type === "term" ? "Term quiz" : "Practice quiz"} · pass {q.pass_percent}%</div></div>
                      <LinkButton href={`/student/quizzes/${q.id}`} size="sm" variant="outline">Open</LinkButton>
                    </div>
                  ))}
                </div>
              ) : null}
              {next ? (
                nextUnlockedRaw !== false ? <LinkButton href={`/student/subjects/${subjectId}/chapters/${next.id}`} className="h-auto min-h-10 w-full whitespace-normal py-2 text-center leading-snug" variant="gold"><span className="min-w-0">Next: {next.title}</span> <ArrowRight /></LinkButton> : <div className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground"><Lock className="h-4 w-4 shrink-0" /> <span data-testid="unlock-hint">{unlockHint}</span></div>
              ) : <div className="rounded-xl bg-green/10 px-3 py-2 text-sm font-medium text-green">This is the last chapter of the subject.</div>}
            </CardContent>
          </Card>

          {!readOnly ? (
            <details className="rounded-2xl border bg-card p-4">
              <summary className="cursor-pointer text-sm font-semibold"><Flag className="mr-1 inline h-4 w-4 text-destructive" /> Report a problem</summary>
              <form action={reportProblem} className="mt-3 space-y-2">
                <input type="hidden" name="content_item_id" value={video?.id ?? items?.[0]?.id ?? ""} />
                <input type="hidden" name="subject_id" value={subjectId} />
                <input type="hidden" name="chapter_id" value={chapterId} />
                <Textarea name="issue" required placeholder="Video not playing, wrong file, broken link…" rows={3} maxLength={1000} aria-label="Problem description" />
                <SubmitButton size="sm" variant="outline">Send report</SubmitButton>
              </form>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
}
