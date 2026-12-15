import { randomBytes } from "node:crypto";
import { mockLog } from "../mock-log";
import type { ProvisionUserInput, ProvisionUserResult, WorkspaceAdapter } from "./types";

export function studentEmailDomain(): string {
  return process.env.NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN ?? "srisriuniversity.edu.in";
}

/** `SSU/ODL/2025/0042` -> `ssu-odl-2025-0042` */
export function enrolmentSlug(enrolmentId: string): string {
  return enrolmentId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function workspaceEmailFor(enrolmentId: string): string {
  return `${enrolmentSlug(enrolmentId)}@${studentEmailDomain()}`;
}

/** 12-char password with mixed classes so it satisfies Workspace's default policy. */
export function generateTempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$!";
  const all = upper + lower + digits + symbols;
  const bytes = randomBytes(12);
  const chars = [
    upper[bytes[0]! % upper.length]!,
    lower[bytes[1]! % lower.length]!,
    digits[bytes[2]! % digits.length]!,
    symbols[bytes[3]! % symbols.length]!,
  ];
  for (let i = 4; i < 12; i++) chars.push(all[bytes[i]! % all.length]!);
  // shuffle deterministically with remaining entropy
  for (let i = chars.length - 1; i > 0; i--) {
    const j = bytes[i % bytes.length]! % (i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join("");
}

const provisioned = new Map<string, { input: ProvisionUserInput; suspended: boolean }>();

export const mockWorkspace: WorkspaceAdapter = {
  name: "mock",

  async provisionUser(input: ProvisionUserInput): Promise<ProvisionUserResult> {
    const email = workspaceEmailFor(input.enrolmentId);
    const created = !provisioned.has(email);
    provisioned.set(email, { input, suspended: false });
    const tempPassword = generateTempPassword();
    mockLog("workspace", "provisionUser", `${email} for ${input.firstName} ${input.lastName} (${created ? "created" : "existing"}); temp password ${tempPassword}`, {
      email,
      tempPassword,
      created,
      personalEmail: input.personalEmail,
    });
    return { email, tempPassword, created };
  },

  async suspendUser(email: string): Promise<{ suspended: boolean }> {
    const rec = provisioned.get(email);
    if (rec) rec.suspended = true;
    mockLog("workspace", "suspendUser", email);
    return { suspended: true };
  },
};
