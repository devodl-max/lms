import { adapterName } from "../env";
import { mockErp } from "./mock";
import { httpErp } from "./real";
import type { ErpAdapter } from "./types";

export * from "./types";
export { mockErp } from "./mock";
export { httpErp } from "./real";

export function resolveErp(): ErpAdapter {
  return adapterName("ADAPTER_ERP", ["mock", "http"] as const, "mock") === "http" ? httpErp : mockErp;
}
