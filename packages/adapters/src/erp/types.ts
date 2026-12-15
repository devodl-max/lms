export type ErpProvider = "mock" | "http";

export interface ErpStudentRow {
  enrolmentId: string;
  name: string;
  email?: string;
  mobile?: string;
  program: string;
  batch: string;
  semester?: number;
  status: string;
  [key: string]: unknown;
}

export interface ErpFeeRow {
  enrolmentId: string;
  invoiceNo?: string;
  head: string;
  amount: number;
  /** ISO date */
  dueAt?: string;
  paidAt?: string;
  status: "due" | "paid" | "overdue" | "waived";
  [key: string]: unknown;
}

export interface ErpResultRow {
  enrolmentId: string;
  semester: number;
  subjectCode: string;
  internal?: number;
  external?: number;
  total: number;
  grade: string;
  points?: number;
  result: "pass" | "fail" | "absent" | "withheld";
  [key: string]: unknown;
}

export interface ErpBatchResult {
  accepted: number;
  rejected: number;
  batchRef: string;
  errors?: Array<{ row: number; message: string }>;
}

export interface ErpAdapter {
  readonly name: ErpProvider;
  exportStudents(rows: ErpStudentRow[]): Promise<ErpBatchResult>;
  importFees(since?: string): Promise<ErpFeeRow[]>;
  pushResults(rows: ErpResultRow[]): Promise<ErpBatchResult>;
}
