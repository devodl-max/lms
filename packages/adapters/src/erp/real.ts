import { fetchJson, requireEnv } from "../env";
import type { ErpAdapter, ErpBatchResult, ErpFeeRow, ErpResultRow, ErpStudentRow } from "./types";

/** Generic JSON-over-HTTP ERP bridge: POST /students, GET /fees?since=, POST /results with an API key header. */
function erp() {
  return {
    base: requireEnv("ERP_BASE_URL").replace(/\/$/, ""),
    headers: { "x-api-key": requireEnv("ERP_API_KEY"), "Content-Type": "application/json" },
  };
}

export const httpErp: ErpAdapter = {
  name: "http",

  async exportStudents(rows: ErpStudentRow[]): Promise<ErpBatchResult> {
    const { base, headers } = erp();
    return fetchJson<ErpBatchResult>(`${base}/students`, { method: "POST", headers, body: JSON.stringify({ rows }), label: "erp exportStudents" });
  },

  async importFees(since?: string): Promise<ErpFeeRow[]> {
    const { base, headers } = erp();
    const q = since ? `?since=${encodeURIComponent(since)}` : "";
    const r = await fetchJson<{ rows: ErpFeeRow[] } | ErpFeeRow[]>(`${base}/fees${q}`, { headers, label: "erp importFees" });
    return Array.isArray(r) ? r : (r.rows ?? []);
  },

  async pushResults(rows: ErpResultRow[]): Promise<ErpBatchResult> {
    const { base, headers } = erp();
    return fetchJson<ErpBatchResult>(`${base}/results`, { method: "POST", headers, body: JSON.stringify({ rows }), label: "erp pushResults" });
  },
};
