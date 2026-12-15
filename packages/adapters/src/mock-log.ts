/**
 * Ring buffer of the last 200 events that mock adapters "sent".
 * The UI reads this via getMockLog() so testers can see OTPs, emails, etc.
 */
export interface MockLogEntry {
  id: number;
  at: string; // ISO timestamp
  adapter: string;
  action: string;
  summary: string;
  payload?: unknown;
}

export const MOCK_LOG_CAPACITY = 200;

const buffer: MockLogEntry[] = [];
let seq = 0;

/** Record a mock event. Returns the stored entry. */
export function mockLog(adapter: string, action: string, summary: string, payload?: unknown): MockLogEntry {
  const entry: MockLogEntry = { id: ++seq, at: new Date().toISOString(), adapter, action, summary, payload };
  buffer.push(entry);
  if (buffer.length > MOCK_LOG_CAPACITY) buffer.splice(0, buffer.length - MOCK_LOG_CAPACITY);
  if (process.env.ADAPTER_MOCK_QUIET !== "1") {
    console.log(`[mock:${adapter}] ${action} - ${summary}`);
  }
  return entry;
}

/** Newest-last copy of the ring buffer. */
export function getMockLog(): MockLogEntry[] {
  return buffer.slice();
}

export function clearMockLog(): void {
  buffer.length = 0;
}
