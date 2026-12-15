import { createSign } from "node:crypto";
import { fetchJson, requireEnv } from "../env";
import { generateTempPassword, workspaceEmailFor } from "./mock";
import type { ProvisionUserInput, ProvisionUserResult, WorkspaceAdapter } from "./types";

/**
 * Google Workspace Admin SDK Directory API using a service account with domain-wide delegation,
 * impersonating GOOGLE_WORKSPACE_ADMIN_EMAIL. GOOGLE_SERVICE_ACCOUNT_JSON holds the key file
 * contents (JSON string, or base64 of it).
 */
const SCOPES = ["https://www.googleapis.com/auth/admin.directory.user"];
let cachedToken: { value: string; expiresAt: number } | null = null;

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function serviceAccount(): { client_email: string; private_key: string; token_uri?: string } {
  const raw = requireEnv("GOOGLE_SERVICE_ACCOUNT_JSON").trim();
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  return JSON.parse(json);
}

/** Signs an RS256 JWT with the service-account private key and exchanges it for an access token. */
export async function googleAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const sa = serviceAccount();
  const admin = requireEnv("GOOGLE_WORKSPACE_ADMIN_EMAIL");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      sub: admin,
      scope: SCOPES.join(" "),
      aud: sa.token_uri ?? "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = b64url(signer.sign(sa.private_key));
  const assertion = `${header}.${claims}.${signature}`;
  const res = await fetchJson<{ access_token: string; expires_in: number }>(sa.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
    label: "google token",
  });
  cachedToken = { value: res.access_token, expiresAt: Date.now() + res.expires_in * 1000 };
  return res.access_token;
}

const DIR = "https://admin.googleapis.com/admin/directory/v1";

export const googleWorkspace: WorkspaceAdapter = {
  name: "google",

  async provisionUser(input: ProvisionUserInput): Promise<ProvisionUserResult> {
    const token = await googleAccessToken();
    const email = workspaceEmailFor(input.enrolmentId);
    const tempPassword = generateTempPassword();
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

    // Reuse an existing account (re-provision after a failed email, say) instead of failing.
    const existing = await fetch(`${DIR}/users/${encodeURIComponent(email)}`, { headers });
    if (existing.ok) {
      await fetchJson(`${DIR}/users/${encodeURIComponent(email)}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ password: tempPassword, changePasswordAtNextLogin: true, suspended: false }),
        label: "google resetPassword",
      });
      return { email, tempPassword, created: false };
    }

    await fetchJson(`${DIR}/users`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        primaryEmail: email,
        name: { givenName: input.firstName, familyName: input.lastName || "." },
        password: tempPassword,
        changePasswordAtNextLogin: true,
        recoveryEmail: input.personalEmail,
        orgUnitPath: input.orgUnitPath ?? "/Students/ODL",
        externalIds: [{ type: "organization", value: input.enrolmentId }],
      }),
      label: "google createUser",
    });
    return { email, tempPassword, created: true };
  },

  async suspendUser(email: string): Promise<{ suspended: boolean }> {
    const token = await googleAccessToken();
    await fetchJson(`${DIR}/users/${encodeURIComponent(email)}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ suspended: true }),
      label: "google suspendUser",
    });
    return { suspended: true };
  },
};
