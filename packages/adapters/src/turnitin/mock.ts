import { fnv1a } from "../env";
import { mockLog } from "../mock-log";
import type { TurnitinAdapter, TurnitinReport, TurnitinSubmitInput, TurnitinSubmitResult } from "./types";

/** Similarity score derived from the submission id: 5..45 inclusive, stable across runs. */
export function mockSimilarityScore(submissionId: string): number {
  return 5 + (fnv1a(submissionId) % 41);
}

const submissions = new Map<string, { submissionId: string; submittedAt: number }>();

/** Reports flip from pending to complete after this many ms so the UI can show a "processing" state once. */
const MOCK_REPORT_DELAY_MS = 3_000;

export const mockTurnitin: TurnitinAdapter = {
  name: "mock",

  async submit(input: TurnitinSubmitInput): Promise<TurnitinSubmitResult> {
    const turnitinId = `tii_mock_${input.submissionId}`;
    submissions.set(turnitinId, { submissionId: input.submissionId, submittedAt: Date.now() });
    mockLog("turnitin", "submit", `${turnitinId} "${input.title}" (${input.fileRef ?? `${(input.text ?? "").length} chars`})`, {
      ...input,
      text: input.text ? `${input.text.slice(0, 200)}...` : undefined,
      turnitinId,
    });
    return { turnitinId, status: "pending" };
  },

  async getReport(turnitinId: string): Promise<TurnitinReport> {
    const submissionId = submissions.get(turnitinId)?.submissionId ?? turnitinId.replace(/^tii_mock_/, "");
    const submittedAt = submissions.get(turnitinId)?.submittedAt ?? 0;
    const complete = Date.now() - submittedAt >= MOCK_REPORT_DELAY_MS;
    const report: TurnitinReport = {
      similarityScore: mockSimilarityScore(submissionId),
      reportUrl: `/faculty/turnitin/mock/${encodeURIComponent(turnitinId)}`,
      status: complete ? "complete" : "pending",
    };
    mockLog("turnitin", "getReport", `${turnitinId} score=${report.similarityScore} ${report.status}`, report);
    return report;
  },
};
