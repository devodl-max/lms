export type WorkspaceProvider = "mock" | "google";

export interface ProvisionUserInput {
  firstName: string;
  lastName: string;
  enrolmentId: string;
  /** Used as the recovery email and to send the temporary password. */
  personalEmail: string;
  orgUnitPath?: string;
}

export interface ProvisionUserResult {
  /** `<enrolment-id-slug>@srisriuniversity.edu.in` */
  email: string;
  tempPassword: string;
  /** false when the account already existed and was reused. */
  created: boolean;
}

export interface WorkspaceAdapter {
  readonly name: WorkspaceProvider;
  provisionUser(input: ProvisionUserInput): Promise<ProvisionUserResult>;
  suspendUser(email: string): Promise<{ suspended: boolean }>;
}
