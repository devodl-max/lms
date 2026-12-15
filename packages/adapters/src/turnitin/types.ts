export type TurnitinProvider = "mock" | "turnitin";

export interface TurnitinSubmitInput {
  submissionId: string;
  /** Storage path or URL of the uploaded file. */
  fileRef?: string;
  /** Plain text answer when there is no file. */
  text?: string;
  title: string;
  authorId: string;
  authorName?: string;
}

export interface TurnitinSubmitResult {
  turnitinId: string;
  status: "pending" | "processing" | "complete" | "error";
}

export interface TurnitinReport {
  /** 0..100 overall similarity. */
  similarityScore: number;
  reportUrl: string;
  status: "pending" | "complete";
}

export interface TurnitinAdapter {
  readonly name: TurnitinProvider;
  submit(input: TurnitinSubmitInput): Promise<TurnitinSubmitResult>;
  getReport(turnitinId: string): Promise<TurnitinReport>;
}
