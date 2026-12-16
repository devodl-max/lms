/** Teams recordings live behind Microsoft Graph (they need the service token), so the UI plays them through the LMS. */
export function recordingHref(sessionId: string, url: string | null | undefined): string | null {
  if (!url) return null;
  return /^https:\/\/graph\.microsoft\.com\//i.test(url) ? `/api/sessions/${sessionId}/recording` : url;
}
