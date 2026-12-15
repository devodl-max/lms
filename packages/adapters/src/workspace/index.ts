import { adapterName } from "../env";
import { mockWorkspace } from "./mock";
import { googleWorkspace } from "./real";
import type { WorkspaceAdapter } from "./types";

export * from "./types";
export { mockWorkspace, enrolmentSlug, workspaceEmailFor, generateTempPassword, studentEmailDomain } from "./mock";
export { googleWorkspace, googleAccessToken } from "./real";

export function resolveWorkspace(): WorkspaceAdapter {
  return adapterName("ADAPTER_WORKSPACE", ["mock", "google"] as const, "mock") === "google" ? googleWorkspace : mockWorkspace;
}
