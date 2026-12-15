import { adapterName } from "../env";
import { mockMeetings } from "./mock";
import { graphMeetings } from "./real";
import type { MeetingsAdapter } from "./types";

export * from "./types";
export { mockMeetings } from "./mock";
export { graphMeetings } from "./real";

export function resolveMeetings(): MeetingsAdapter {
  return adapterName("ADAPTER_MEETINGS", ["mock", "graph"] as const, "mock") === "graph" ? graphMeetings : mockMeetings;
}
