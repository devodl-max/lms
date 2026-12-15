export type MeetingsProvider = "mock" | "graph";

export interface CreateMeetingInput {
  subject: string;
  /** ISO timestamps. */
  startsAt: string;
  endsAt: string;
  /** Faculty email that should be able to manage the meeting. */
  coOrganizerEmail?: string;
  /** LMS sessions.id, stored as externalId on the meeting. */
  sessionId: string;
  /** Mock only: used to synthesise an attendance report. */
  participants?: Array<{ email: string; name?: string }>;
  recordAutomatically?: boolean;
}

export interface Meeting {
  meetingId: string;
  joinUrl: string;
  provider: "teams";
  subject?: string;
  startsAt?: string;
  endsAt?: string;
}

export interface UpdateMeetingInput {
  subject?: string;
  startsAt?: string;
  endsAt?: string;
}

export interface AttendanceRecord {
  email: string;
  name?: string;
  joinedAt: string;
  leftAt: string;
  durationMinutes: number;
}

export interface BreakoutRoomInput {
  name: string;
  participantEmails: string[];
}

export interface BreakoutRoom extends BreakoutRoomInput {
  roomId: string;
  joinUrl: string;
}

export interface MeetingsAdapter {
  readonly name: MeetingsProvider;
  createMeeting(input: CreateMeetingInput): Promise<Meeting>;
  updateMeeting(meetingId: string, patch: UpdateMeetingInput): Promise<Meeting>;
  cancelMeeting(meetingId: string): Promise<{ cancelled: boolean }>;
  getAttendanceReport(meetingId: string): Promise<AttendanceRecord[]>;
  getRecording(meetingId: string): Promise<{ url?: string }>;
  createBreakoutRooms(meetingId: string, rooms: BreakoutRoomInput[]): Promise<BreakoutRoom[]>;
}
