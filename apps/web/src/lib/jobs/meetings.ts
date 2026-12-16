import { addMs, DAY, logSystem, nowOf, runTimed, type JobContext, type JobResult } from "./types";

interface SessionRow {
  id: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  faculty_id: string | null;
  provider: string;
  subjects: { name: string } | null;
  profiles: { email: string | null; full_name: string } | null;
}

/** Microsoft Graph client-credentials token (app-only). */
async function graphToken(env: JobContext["env"]): Promise<string> {
  const tenant = env("MS_TENANT_ID");
  const body = new URLSearchParams({
    client_id: env("MS_CLIENT_ID") ?? "",
    client_secret: env("MS_CLIENT_SECRET") ?? "",
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });
  const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, { method: "POST", body });
  if (!res.ok) throw new Error(`Graph token failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { access_token: string };
  return json.access_token;
}

/** Create an online meeting on behalf of the service account; faculty is added as co-organizer. */
async function graphCreateMeeting(env: JobContext["env"], s: SessionRow): Promise<{ meetingId: string; joinUrl: string }> {
  const token = await graphToken(env);
  // onlineMeetings needs the organiser's object ID (GUID) in the URL, not the UPN.
  const upn = env("MS_SERVICE_ACCOUNT_OBJECT_ID") || env("MS_SERVICE_ACCOUNT_UPN") || "";
  const payload: Record<string, unknown> = {
    subject: s.title ?? s.subjects?.name ?? "Live class",
    startDateTime: s.starts_at,
    endDateTime: s.ends_at,
    externalId: s.id, // createOrGet: idempotent per LMS session
  };
  if (s.profiles?.email) {
    payload.participants = {
      attendees: [{ upn: s.profiles.email, role: "coorganizer", identity: { user: { displayName: s.profiles.full_name } } }],
    };
  }
  const post = () => fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(upn)}/onlineMeetings/createOrGet`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  let res = await post();
  if (!res.ok && payload.participants) {
    const text = await res.clone().text();
    // 6010: faculty email is not a Microsoft 365 user of the tenant → create without the co-organiser.
    if (/6010|CoOrganizer|Non AAD/i.test(text)) { delete payload.participants; res = await post(); }
  }
  if (!res.ok) throw new Error(`Graph createMeeting failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { id: string; joinWebUrl: string };
  // createOrGet ignores meeting options; apply them afterwards (best-effort).
  await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(upn)}/onlineMeetings/${json.id}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ recordAutomatically: true, allowedPresenters: "roleIsPresenter", lobbyBypassSettings: { scope: "organization" } }),
  }).catch(() => null);
  return { meetingId: json.id, joinUrl: json.joinWebUrl };
}

function mockMeeting(s: SessionRow): { meetingId: string; joinUrl: string } {
  const meetingId = `mock-${s.id}`;
  return { meetingId, joinUrl: `https://teams.microsoft.com/l/meetup-join/mock/${s.id}` };
}

/**
 * jobs-create-meetings: every session in the next 7 days without a join_url gets a Teams meeting.
 * Real Graph is used when MS_TENANT_ID/MS_CLIENT_ID/MS_CLIENT_SECRET are set (or a `createMeeting` hook is provided);
 * otherwise a deterministic mock join URL is generated so the whole flow works without credentials.
 */
export async function createMeetingsJob(ctx: JobContext, opts: { days?: number } = {}): Promise<JobResult> {
  return runTimed("create-meetings", async () => {
    const now = nowOf(ctx);
    const until = addMs(now, (opts.days ?? 7) * DAY);
    const { data, error } = await ctx.db
      .from("sessions")
      .select("id, title, starts_at, ends_at, faculty_id, provider, subjects(name), profiles:faculty_id(email, full_name)")
      .is("join_url", null)
      .neq("status", "cancelled")
      .gte("starts_at", addMs(now, -2 * 60 * 60 * 1000).toISOString())
      .lte("starts_at", until.toISOString())
      .order("starts_at")
      .limit(500);
    if (error) throw new Error(error.message);
    const sessions = (data ?? []) as unknown as SessionRow[];
    const useGraph = !!(ctx.env("MS_TENANT_ID") && ctx.env("MS_CLIENT_ID") && ctx.env("MS_CLIENT_SECRET"));
    let created = 0;
    const failures: string[] = [];
    for (const s of sessions) {
      try {
        let m: { meetingId: string; joinUrl: string };
        if (ctx.hooks?.createMeeting) {
          m = await ctx.hooks.createMeeting({
            sessionId: s.id,
            subject: s.title ?? s.subjects?.name ?? "Live class",
            startsAt: s.starts_at,
            endsAt: s.ends_at,
            coOrganizerEmail: s.profiles?.email ?? undefined,
          });
        } else if (useGraph) {
          m = await graphCreateMeeting(ctx.env, s);
        } else {
          m = mockMeeting(s);
        }
        const { error: upErr } = await ctx.db.from("sessions").update({ join_url: m.joinUrl, teams_meeting_id: m.meetingId }).eq("id", s.id);
        if (upErr) throw new Error(upErr.message);
        created++;
        await logSystem(ctx, "session.meeting_created", "session", s.id, { meeting_id: m.meetingId, mode: ctx.hooks?.createMeeting ? "adapter" : useGraph ? "graph" : "mock", co_organizer: s.profiles?.email ?? null });
      } catch (e) {
        failures.push(`${s.id}: ${String(e)}`);
      }
    }
    return { scanned: sessions.length, created, failed: failures.length, failures: failures.slice(0, 10), mode: useGraph ? "graph" : "mock" };
  });
}
