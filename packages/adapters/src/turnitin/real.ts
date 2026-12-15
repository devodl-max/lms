import { fetchJson, requireEnv } from "../env";
import type { TurnitinAdapter, TurnitinReport, TurnitinSubmitInput, TurnitinSubmitResult } from "./types";

/** Turnitin Core API (TCA): https://developers.turnitin.com/docs/tca */
function tca() {
  const base = requireEnv("TURNITIN_API_URL").replace(/\/$/, "");
  const key = requireEnv("TURNITIN_API_KEY");
  return {
    base,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "X-Turnitin-Integration-Name": "SSU-ODL-LMS",
      "X-Turnitin-Integration-Version": "1.0.0",
    },
  };
}

export const turnitinReal: TurnitinAdapter = {
  name: "turnitin",

  async submit(input: TurnitinSubmitInput): Promise<TurnitinSubmitResult> {
    const { base, headers } = tca();
    const sub = await fetchJson<{ id: string; status: string }>(`${base}/api/v1/submissions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        owner: input.authorId,
        title: input.title,
        submitter: input.authorId,
        metadata: { owners: [{ id: input.authorId, given_name: input.authorName ?? "Student" }], custom: JSON.stringify({ submissionId: input.submissionId }) },
      }),
      label: "turnitin createSubmission",
    });

    // Upload the original: file content when we have a URL, else the plain text.
    let bytes: ArrayBuffer;
    let filename = `${input.submissionId}.txt`;
    if (input.fileRef && /^https?:\/\//.test(input.fileRef)) {
      const res = await fetch(input.fileRef);
      if (!res.ok) throw new Error(`[adapters] turnitin: could not fetch ${input.fileRef}: ${res.status}`);
      bytes = await res.arrayBuffer();
      filename = input.fileRef.split("/").pop()?.split("?")[0] || filename;
    } else {
      const enc = new TextEncoder().encode(input.text ?? "");
      bytes = enc.buffer.slice(enc.byteOffset, enc.byteOffset + enc.byteLength) as ArrayBuffer;
    }
    const up = await fetch(`${base}/api/v1/submissions/${sub.id}/original`, {
      method: "PUT",
      headers: {
        Authorization: headers.Authorization,
        "X-Turnitin-Integration-Name": headers["X-Turnitin-Integration-Name"],
        "X-Turnitin-Integration-Version": headers["X-Turnitin-Integration-Version"],
        "Content-Type": "binary/octet-stream",
        "Content-Disposition": `inline; filename="${filename}"`,
      },
      body: new Blob([bytes]),
    });
    if (!up.ok) throw new Error(`[adapters] turnitin upload failed: ${up.status}`);

    // Request the similarity report; TCA generates it asynchronously.
    await fetchJson(`${base}/api/v1/submissions/${sub.id}/similarity`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ generation_settings: { search_repositories: ["INTERNET", "SUBMITTED_WORK", "PUBLICATION", "CROSSREF"], auto_exclude_self_matching_scope: "ALL" } }),
      label: "turnitin requestSimilarity",
    });
    return { turnitinId: sub.id, status: "processing" };
  },

  async getReport(turnitinId: string): Promise<TurnitinReport> {
    const { base, headers } = tca();
    const r = await fetchJson<{ overall_match_percentage?: number; status: string }>(
      `${base}/api/v1/submissions/${turnitinId}/similarity`,
      { headers, label: "turnitin getSimilarity" },
    );
    const complete = r.status === "COMPLETE";
    let reportUrl = "";
    if (complete) {
      const v = await fetchJson<{ viewer_url: string }>(`${base}/api/v1/submissions/${turnitinId}/viewer-url`, {
        method: "POST",
        headers,
        body: JSON.stringify({ viewer_user_id: "instructor", locale: "en-US", viewer_default_permission_set: "INSTRUCTOR" }),
        label: "turnitin viewerUrl",
      });
      reportUrl = v.viewer_url;
    }
    return { similarityScore: Math.round(r.overall_match_percentage ?? 0), reportUrl, status: complete ? "complete" : "pending" };
  },
};
