import { adapterName } from "../env";
import { inappProctoring } from "./inapp";
import { mockProctoring } from "./mock";
import { mettlProctoring } from "./real";
import type { ProctoringAdapter } from "./types";

export * from "./types";
export { mockProctoring, resetMockProctoring } from "./mock";
export { mettlProctoring } from "./real";
export { inappProctoring } from "./inapp";

/** ADAPTER_PROCTORING = mock (default) | inapp (SSU's own) | mettl. A third-party service (e.g. IG) plugs in here. */
export function resolveProctoring(): ProctoringAdapter {
  const name = adapterName("ADAPTER_PROCTORING", ["mock", "inapp", "mettl"] as const, "mock");
  return name === "mettl" ? mettlProctoring : name === "inapp" ? inappProctoring : mockProctoring;
}
