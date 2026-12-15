import { fnv1a, mockId } from "../env";
import { mockLog } from "../mock-log";
import type {
  AttendanceRecord,
  BreakoutRoom,
  BreakoutRoomInput,
  CreateMeetingInput,
  Meeting,
  MeetingsAdapter,
  UpdateMeetingInput,
} from "./types";

interface MockMeeting extends Meeting {
  sessionId: string;
  participants: Array<{ email: string; name?: string }>;
  cancelled?: boolean;
  rooms: BreakoutRoom[];
}

const meetings = new Map<string, MockMeeting>();

const DEFAULT_PARTICIPANTS = [
  { email: "ananya.sharma@srisriuniversity.edu.in", name: "Ananya Sharma" },
  { email: "rohit.patnaik@srisriuniversity.edu.in", name: "Rohit Patnaik" },
  { email: "priya.mohanty@srisriuniversity.edu.in", name: "Priya Mohanty" },
  { email: "arjun.das@srisriuniversity.edu.in", name: "Arjun Das" },
  { email: "sneha.behera@srisriuniversity.edu.in", name: "Sneha Behera" },
];

function get(meetingId: string): MockMeeting {
  const m = meetings.get(meetingId);
  if (m) return m;
  // Allow lookups of meetings created before a restart: synthesise a shell record.
  const shell: MockMeeting = {
    meetingId,
    joinUrl: `https://teams.microsoft.com/l/meetup-join/mock/${meetingId}`,
    provider: "teams",
    sessionId: "",
    participants: DEFAULT_PARTICIPANTS,
    rooms: [],
    startsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    endsAt: new Date().toISOString(),
  };
  meetings.set(meetingId, shell);
  return shell;
}

export const mockMeetings: MeetingsAdapter = {
  name: "mock",

  async createMeeting(input: CreateMeetingInput): Promise<Meeting> {
    const meetingId = mockId("mtg");
    const m: MockMeeting = {
      meetingId,
      joinUrl: `https://teams.microsoft.com/l/meetup-join/mock/${meetingId}`,
      provider: "teams",
      subject: input.subject,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      sessionId: input.sessionId,
      participants: input.participants?.length ? input.participants : DEFAULT_PARTICIPANTS,
      rooms: [],
    };
    meetings.set(meetingId, m);
    mockLog("meetings", "createMeeting", `${meetingId} "${input.subject}" ${input.startsAt} -> ${input.endsAt} co-org ${input.coOrganizerEmail ?? "-"}`, {
      ...input,
      meetingId,
      joinUrl: m.joinUrl,
    });
    const { sessionId: _s, participants: _p, rooms: _r, ...pub } = m;
    return pub;
  },

  async updateMeeting(meetingId: string, patch: UpdateMeetingInput): Promise<Meeting> {
    const m = get(meetingId);
    Object.assign(m, patch);
    mockLog("meetings", "updateMeeting", `${meetingId} ${JSON.stringify(patch)}`, patch);
    const { sessionId: _s, participants: _p, rooms: _r, ...pub } = m;
    return pub;
  },

  async cancelMeeting(meetingId: string): Promise<{ cancelled: boolean }> {
    const m = get(meetingId);
    m.cancelled = true;
    mockLog("meetings", "cancelMeeting", meetingId);
    return { cancelled: true };
  },

  async getAttendanceReport(meetingId: string): Promise<AttendanceRecord[]> {
    const m = get(meetingId);
    const start = Date.parse(m.startsAt ?? new Date().toISOString());
    const end = Date.parse(m.endsAt ?? new Date(start + 60 * 60 * 1000).toISOString());
    const total = Math.max(1, (end - start) / 60000);
    const seed = fnv1a(meetingId);
    const rows: AttendanceRecord[] = [];
    m.participants.forEach((p, i) => {
      const h = fnv1a(`${seed}:${p.email}`);
      // ~15% of participants are absent; the rest join 0-10 min late and stay 55-100% of the time.
      if (h % 100 < 15 && i !== 0) return;
      const lateMin = h % 11;
      const stayPct = 0.55 + ((h >>> 4) % 46) / 100;
      const joinedAt = start + lateMin * 60000;
      const durationMinutes = Math.max(1, Math.min(total - lateMin, Math.round(total * stayPct)));
      rows.push({
        email: p.email,
        name: p.name,
        joinedAt: new Date(joinedAt).toISOString(),
        leftAt: new Date(joinedAt + durationMinutes * 60000).toISOString(),
        durationMinutes,
      });
    });
    mockLog("meetings", "getAttendanceReport", `${meetingId}: ${rows.length}/${m.participants.length} attended`, rows);
    return rows;
  },

  async getRecording(meetingId: string): Promise<{ url?: string }> {
    const m = get(meetingId);
    if (m.cancelled) return {};
    const url = `https://srisriuniversity-my.sharepoint.com/personal/odl-live_srisriuniversity_edu_in/Documents/Recordings/${encodeURIComponent(m.subject ?? "Session")}-${meetingId}.mp4`;
    mockLog("meetings", "getRecording", `${meetingId} -> ${url}`);
    return { url };
  },

  async createBreakoutRooms(meetingId: string, rooms: BreakoutRoomInput[]): Promise<BreakoutRoom[]> {
    const m = get(meetingId);
    const created = rooms.map((r, i) => ({
      ...r,
      roomId: `${meetingId}_room${i + 1}`,
      joinUrl: `https://teams.microsoft.com/l/meetup-join/mock/${meetingId}/room/${i + 1}`,
    }));
    m.rooms = created;
    mockLog("meetings", "createBreakoutRooms", `${meetingId}: ${created.map((r) => `${r.name} (${r.participantEmails.length})`).join(", ")}`, created);
    return created;
  },
};
