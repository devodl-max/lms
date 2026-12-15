export interface BrandOpts {
  /** PNG bytes of public/brand/ssu-logo.png; a placeholder circle is drawn when omitted. */
  logoPng?: Uint8Array;
}

export interface ReceiptInput extends BrandOpts {
  receiptNo: string;
  studentName: string;
  enrolmentId?: string;
  program: string;
  items: Array<{ label: string; amount: number }>;
  total: number;
  /** ISO timestamp. */
  paidAt: string;
  paymentId: string;
  gateway: string;
  invoiceNo?: string;
  orderId?: string;
  email?: string;
  mobile?: string;
}

export interface HallTicketInput extends BrandOpts {
  hallTicketNo: string;
  studentName: string;
  enrolmentId: string;
  program: string;
  batch: string;
  semester?: string | number;
  exams: Array<{ subject: string; code?: string; date: string; time: string; duration: string; mode?: string }>;
  photoUrl?: string;
  instructions: string[];
  /** Encoded into the QR so invigilators can validate the ticket. */
  qrToken?: string;
  verifyUrl?: string;
}

export interface MarksheetRow {
  code: string;
  subject: string;
  credits: number;
  internal: number;
  external: number;
  total: number;
  grade: string;
  points: number;
}

export interface MarksheetInput extends BrandOpts {
  studentName: string;
  enrolmentId: string;
  program: string;
  batch: string;
  semester: string | number;
  rows: MarksheetRow[];
  sgpa: number;
  cgpa?: number;
  result: string;
  /** ISO timestamp. */
  issuedAt: string;
  qrToken: string;
  verifyUrl: string;
  serialNo?: string;
  registrarName?: string;
}

export interface CertificateInput extends BrandOpts {
  type: "provisional" | "degree";
  studentName: string;
  enrolmentId: string;
  program: string;
  batch: string;
  cgpa: number;
  /** ISO timestamp. */
  issuedAt: string;
  qrToken: string;
  verifyUrl: string;
  registrarName?: string;
  viceChancellorName?: string;
  serialNo?: string;
  /** e.g. "First Class with Distinction"; derived from CGPA when omitted. */
  division?: string;
}

export interface IdCardInput extends BrandOpts {
  studentName: string;
  enrolmentId: string;
  program: string;
  batch: string;
  /** ISO date. */
  validTill: string;
  photoUrl?: string;
  mobile: string;
  bloodGroup?: string;
  email?: string;
  emergencyContact?: string;
  qrToken?: string;
  verifyUrl?: string;
}
