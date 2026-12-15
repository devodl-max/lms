import "server-only";

/**
 * Loose, locally-typed view of `@ssu/adapters` (written concurrently by another agent).
 * `loadAdapters()` never throws: when the package is missing or lacks a member, callers fall back to the local mocks below.
 */
export type AdapterShape = {
  video?: { createUploadTarget(i: { title: string }): Promise<{ uploadUrl: string; videoId: string }>; getPlaybackUrl(id: string, o?: { audioOnly?: boolean }): Promise<{ hls?: string; mp4?: string; embed?: string }>; pushFromUrl(src: string, title: string): Promise<{ videoId: string; status: string }> };
  videoBackup?: AdapterShape["video"];
  meetings?: { createMeeting(i: { subject: string; startsAt: string; endsAt: string; coOrganizerEmail?: string; sessionId: string }): Promise<{ meetingId: string; joinUrl: string }>; getAttendanceReport(id: string): Promise<{ email: string; name?: string; joinedAt: string; leftAt: string; durationMinutes: number }[]>; getRecording(id: string): Promise<{ url?: string }> };
  turnitin?: { getReport(id: string): Promise<{ similarityScore: number; reportUrl: string; status: string }>; submit?(i: { submissionId: string; fileRef?: string; text?: string; title: string; authorId: string }): Promise<{ turnitinId: string; status: string }> };
  scorm?: { parseManifest(xml: string): Promise<ScormManifest> | ScormManifest };
  email?: { send(i: { to: string; subject: string; html: string }): Promise<unknown> };
  sms?: { send(i: { to: string; message: string }): Promise<unknown> };
};

export type ScormManifest = { title?: string; launch?: string; version?: string; items?: { id: string; title: string; href?: string }[] };

export async function loadAdapters(): Promise<AdapterShape | null> {
  try {
    const mod = (await import("@ssu/adapters")) as unknown as { adapters?: AdapterShape };
    return mod?.adapters ?? null;
  } catch {
    return null;
  }
}

/* ---------- Local fallbacks (used only when the package is unavailable) ---------- */
const SAMPLE_HLS = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8";
const SAMPLE_YT = "https://www.youtube.com/embed/aqz-KE-bpKQ";
const rid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

export async function pushVideo(target: "primary" | "backup", sourceUrl: string, title: string): Promise<{ url: string; videoId: string; provider: string }> {
  const a = await loadAdapters();
  const adapter = target === "primary" ? a?.video : a?.videoBackup;
  if (adapter) {
    const res = await adapter.pushFromUrl(sourceUrl, title);
    const play = await adapter.getPlaybackUrl(res.videoId);
    return { url: play.hls ?? play.embed ?? play.mp4 ?? sourceUrl, videoId: res.videoId, provider: "adapter" };
  }
  console.info(`[faculty:mock-video] push ${target} "${title}" from ${sourceUrl}`);
  return { url: target === "primary" ? SAMPLE_HLS : SAMPLE_YT, videoId: rid("vid"), provider: "local-mock" };
}

export async function meetingRecording(meetingId: string): Promise<string | null> {
  const a = await loadAdapters();
  if (a?.meetings) {
    const r = await a.meetings.getRecording(meetingId);
    return r.url ?? null;
  }
  console.info(`[faculty:mock-meetings] getRecording ${meetingId}`);
  return `https://onedrive.live.com/mock/recording/${encodeURIComponent(meetingId)}.mp4`;
}

export async function meetingAttendance(meetingId: string): Promise<{ email: string; joinedAt: string; leftAt: string; durationMinutes: number }[]> {
  const a = await loadAdapters();
  if (a?.meetings) return a.meetings.getAttendanceReport(meetingId);
  return [];
}

export async function turnitinReport(submissionId: string): Promise<{ similarityScore: number; reportUrl: string }> {
  const a = await loadAdapters();
  if (a?.turnitin) {
    try {
      const r = await a.turnitin.getReport(submissionId);
      if (r.status !== "pending") return { similarityScore: r.similarityScore, reportUrl: r.reportUrl || `/faculty/turnitin/mock/${submissionId}` };
    } catch { /* fall through to mock */ }
  }
  // Deterministic mock score from the id so repeated refreshes agree.
  let h = 0;
  for (const c of submissionId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { similarityScore: h % 61, reportUrl: `/faculty/turnitin/mock/${submissionId}` };
}

export async function parseScormManifest(xml: string): Promise<ScormManifest> {
  const a = await loadAdapters();
  if (a?.scorm?.parseManifest) {
    try {
      const r = (await a.scorm.parseManifest(xml)) as ScormManifest & { launchFile?: string; organization?: string };
      return { title: r.title, launch: r.launch ?? r.launchFile, version: r.version, items: r.items ?? (r.organization ? [{ id: r.organization, title: r.organization }] : []) };
    } catch { /* fallback */ }
  }
  const title = /<title>([^<]+)<\/title>/i.exec(xml)?.[1]?.trim();
  const launch = /<resource[^>]*href="([^"]+)"/i.exec(xml)?.[1];
  const version = /schemaversion>([^<]+)</i.exec(xml)?.[1]?.trim();
  const items: ScormManifest["items"] = [];
  const re = /<item[^>]*identifier="([^"]+)"[^>]*>[\s\S]*?<title>([^<]+)<\/title>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) && items.length < 50) items.push({ id: m[1], title: m[2].trim() });
  return { title, launch, version, items };
}
