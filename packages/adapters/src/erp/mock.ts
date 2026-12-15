import { mockId } from "../env";
import { mockLog } from "../mock-log";
import type { ErpAdapter, ErpBatchResult, ErpFeeRow, ErpResultRow, ErpStudentRow } from "./types";

const exported: ErpStudentRow[] = [];
const pushed: ErpResultRow[] = [];

export const mockErp: ErpAdapter = {
  name: "mock",

  async exportStudents(rows: ErpStudentRow[]): Promise<ErpBatchResult> {
    exported.push(...rows);
    const batchRef = mockId("erpexp");
    mockLog("erp", "exportStudents", `${rows.length} students (batch ${batchRef})`, { batchRef, rows });
    return { accepted: rows.length, rejected: 0, batchRef };
  },

  async importFees(since?: string): Promise<ErpFeeRow[]> {
    // Echo back fee rows for any students exported so far so the import round-trip has data.
    const rows: ErpFeeRow[] = exported.slice(-10).map((s, i) => ({
      enrolmentId: s.enrolmentId,
      invoiceNo: `ERP-${new Date().getFullYear()}-${String(i + 1).padStart(4, "0")}`,
      head: "Semester fee",
      amount: 15000,
      dueAt: new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10),
      status: "due",
    }));
    mockLog("erp", "importFees", `${rows.length} fee rows since ${since ?? "beginning"}`, rows);
    return rows;
  },

  async pushResults(rows: ErpResultRow[]): Promise<ErpBatchResult> {
    pushed.push(...rows);
    const batchRef = mockId("erpres");
    mockLog("erp", "pushResults", `${rows.length} result rows (batch ${batchRef})`, { batchRef, rows });
    return { accepted: rows.length, rejected: 0, batchRef };
  },
};
