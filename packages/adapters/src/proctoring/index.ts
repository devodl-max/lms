import { adapterName } from "../env";
import { mockProctoring } from "./mock";
import { mettlProctoring } from "./real";
import type { ProctoringAdapter } from "./types";

export * from "./types";
export { mockProctoring, resetMockProctoring } from "./mock";
export { mettlProctoring } from "./real";

export function resolveProctoring(): ProctoringAdapter {
  return adapterName("ADAPTER_PROCTORING", ["mock", "mettl"] as const, "mock") === "mettl"
    ? mettlProctoring
    : mockProctoring;
}
