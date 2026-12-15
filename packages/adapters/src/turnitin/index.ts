import { adapterName } from "../env";
import { mockTurnitin } from "./mock";
import { turnitinReal } from "./real";
import type { TurnitinAdapter } from "./types";

export * from "./types";
export { mockTurnitin, mockSimilarityScore } from "./mock";
export { turnitinReal } from "./real";

export function resolveTurnitin(): TurnitinAdapter {
  return adapterName("ADAPTER_TURNITIN", ["mock", "turnitin"] as const, "mock") === "turnitin"
    ? turnitinReal
    : mockTurnitin;
}
