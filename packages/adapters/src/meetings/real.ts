import { fetchJson, optionalEnv, requireEnv } from "../env";
import type {
  AttendanceRecord,
  BreakoutRoom,
  BreakoutRoomInput,
  CreateMeetingInput,
  Meeting,
  MeetingsAdapter,
  UpdateMeetingInput,
} from "./types";

/**
 * Microsoft Teams via Graph, acting as a service account (application permissions
 * OnlineMeetings.ReadWrite.All + OnlineMeetingArtifact.Read.All, with an application access
 * policy granted to MS_SERVICE_ACCOUNT_UPN).
 */
let cachedToken: { value: string; expiresAt: number } | null = null;

async function graphToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const tenant = requireEnv("MS_TENANT_ID");
  const res = await fetchJson<{ access_token: string; expires_in: number }>(
    `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: requireEnv("MS_CLIENT_ID"),
        client_secret: requireEnv("MS_CLIENT_SECRET"),
        scope: "https://graph.microsoft.com/.default",
      }).toString(),
      label: "graph token",
    },
  );
  cachedToken = { value: res.access_token, expiresAt: Date.now() + res.expires_in * 1000 };
  return res.access_token;
}

/**
 * The onlineMeetings API only accepts the organiser's Entra object ID in the URL (a UPN gives
 * "userId in request URL is not a valid GUID"). Use MS_SERVICE_ACCOUNT_OBJECT_ID, or resolve the UPN once.
 */
let cachedUserId: string | null = null;
async function serviceAccountId(): Promise<string> {
  if (cachedUserId) return cachedUserId;
  const configured = optionalEnv("MS_SERVICE_ACCOUNT_OBJECT_ID", "");
  if (configured) return (cachedUserId = configured);
  const upn = optionalEnv("MS_SERVICE_ACCOUNT_UPN", "classes@srisriuniversity.edu.in");
  const token = await graphToken();
  const u = await fetchJson<{ id: string }>(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(upn)}?$select=id`, { headers: { Authorization: `Bearer ${token}` }, label: "graph resolve service account" });
  return (cachedUserId = u.id);
}
async function userBase(): Promise<string> {
  return `https://graph.microsoft.com/v1.0/users/${await serviceAccountId()}`;
}

async function graph<T>(path: string, init: RequestInit & { label?: string } = {}): Promise<T> {
  const token = await graphToken();
  return fetchJson<T>(path.startsWith("https://") ? path : `${await userBase()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

interface GraphMeeting {
  id: string;
  joinWebUrl: string;
  subject?: string;
  startDateTime?: string;
  endDateTime?: string;
}

function toMeeting(m: GraphMeeting): Meeting {
  return { meetingId: m.id, joinUrl: m.joinWebUrl, provider: "teams", subject: m.subject, startsAt: m.startDateTime, endsAt: m.endDateTime };
}

export const graphMeetings: MeetingsAdapter = {
  name: "graph",

  async createMeeting(input: CreateMeetingInput): Promise<Meeting> {
    // createOrGet is idempotent on externalId (the LMS session id): re-running the job never duplicates a meeting.
    // It only accepts subject / times / externalId / participants, so meeting options are applied with a PATCH after.
    const body: Record<string, unknown> = {
      subject: input.subject,
      startDateTime: input.startsAt,
      endDateTime: input.endsAt,
      externalId: input.sessionId,
    };
    if (input.coOrganizerEmail) {
      body.participants = { attendees: [{ upn: input.coOrganizerEmail, role: "coorganizer" }] };
    }
    let m: GraphMeeting;
    try {
      m = await graph<GraphMeeting>("/onlineMeetings/createOrGet", { method: "POST", body: JSON.stringify(body), label: "graph createMeeting" });
    } catch (e) {
      // 6010: the faculty email is not a Microsoft 365 user of the tenant, so it cannot be co-organiser.
      // Create the meeting without the co-organiser; faculty still join from the LMS link.
      if (!body.participants || !/6010|CoOrganizer|Non AAD/i.test(String(e))) throw e;
      delete body.participants;
      m = await graph<GraphMeeting>("/onlineMeetings/createOrGet", { method: "POST", body: JSON.stringify(body), label: "graph createMeeting (no co-organiser)" });
    }
    try {
      await graph(`/onlineMeetings/${m.id}`, {
        method: "PATCH",
        body: JSON.stringify({ recordAutomatically: input.recordAutomatically ?? true, allowAttendeeToEnableCamera: true, lobbyBypassSettings: { scope: "organization" } }),
        label: "graph meeting options",
      });
    } catch {
      // Options are best-effort: the meeting and its link exist; the Teams meeting policy still applies.
    }
    return toMeeting(m);
  },

  async updateMeeting(meetingId: string, patch: UpdateMeetingInput): Promise<Meeting> {
    const body: Record<string, unknown> = {};
    if (patch.subject) body.subject = patch.subject;
    if (patch.startsAt) body.startDateTime = patch.startsAt;
    if (patch.endsAt) body.endDateTime = patch.endsAt;
    const m = await graph<GraphMeeting>(`/onlineMeetings/${meetingId}`, { method: "PATCH", body: JSON.stringify(body), label: "graph updateMeeting" });
    return toMeeting(m);
  },

  async cancelMeeting(meetingId: string): Promise<{ cancelled: boolean }> {
    await graph(`/onlineMeetings/${meetingId}`, { method: "DELETE", label: "graph deleteMeeting" });
    return { cancelled: true };
  },

  async getAttendanceReport(meetingId: string): Promise<AttendanceRecord[]> {
    const list = await graph<{ value: Array<{ id: string }> }>(`/onlineMeetings/${meetingId}/attendanceReports`, { label: "graph attendanceReports" });
    const out: AttendanceRecord[] = [];
    for (const rep of list.value ?? []) {
      const r = await graph<{
        attendanceRecords: Array<{
          emailAddress?: string;
          identity?: { displayName?: string };
          totalAttendanceInSeconds: number;
          attendanceIntervals: Array<{ joinDateTime: string; leaveDateTime: string }>;
        }>;
      }>(`/onlineMeetings/${meetingId}/attendanceReports/${rep.id}?$expand=attendanceRecords`, { label: "graph attendanceReport" });
      for (const a of r.attendanceRecords ?? []) {
        const intervals = a.attendanceIntervals ?? [];
        out.push({
          email: a.emailAddress ?? "",
          name: a.identity?.displayName,
          joinedAt: intervals[0]?.joinDateTime ?? "",
          leftAt: intervals[intervals.length - 1]?.leaveDateTime ?? "",
          durationMinutes: Math.round((a.totalAttendanceInSeconds ?? 0) / 60),
        });
      }
    }
    return out;
  },

  async getRecording(meetingId: string): Promise<{ url?: string }> {
    const r = await graph<{ value: Array<{ id: string; recordingContentUrl?: string }> }>(`/onlineMeetings/${meetingId}/recordings`, { label: "graph recordings" });
    const first = r.value?.[0];
    return { url: first?.recordingContentUrl ?? (first ? `${await userBase()}/onlineMeetings/${meetingId}/recordings/${first.id}/content` : undefined) };
  },

  async createBreakoutRooms(meetingId: string, rooms: BreakoutRoomInput[]): Promise<BreakoutRoom[]> {
    // Graph has no public breakout-room API; create one ad-hoc meeting per room and return join links.
    const parent = await graph<GraphMeeting>(`/onlineMeetings/${meetingId}`, { label: "graph getMeeting" });
    const out: BreakoutRoom[] = [];
    for (const [i, room] of rooms.entries()) {
      const m = await graph<GraphMeeting>("/onlineMeetings", {
        method: "POST",
        body: JSON.stringify({
          subject: `${parent.subject ?? "Session"} - ${room.name}`,
          startDateTime: parent.startDateTime,
          endDateTime: parent.endDateTime,
          externalId: `${meetingId}-room-${i + 1}`,
          participants: { attendees: room.participantEmails.map((upn) => ({ upn, role: "attendee" })) },
        }),
        label: "graph createBreakoutRoom",
      });
      out.push({ ...room, roomId: m.id, joinUrl: m.joinWebUrl });
    }
    return out;
  },
};
