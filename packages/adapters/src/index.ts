/**
 * @ssu/adapters - integration adapters for the SSU ODL LMS.
 *
 * `adapters.<name>` resolves lazily from `ADAPTER_<NAME>` ("mock" by default). Mocks make every
 * flow work with no credentials and record what they "sent" in a ring buffer (`getMockLog()`).
 */
export { adapters, getAdapter, resetAdapters, adapterStatus, ADAPTER_ENV } from "./registry";
export type { AdapterMap, AdapterName } from "./registry";

export { getMockLog, clearMockLog, MOCK_LOG_CAPACITY } from "./mock-log";
export type { MockLogEntry } from "./mock-log";

export { notify, renderTemplate, sendMulti } from "./notify";
export type { NotifyChannel, SendMultiInput, SendMultiResult } from "./notify";

export * from "./payment/index";
export * from "./sms/index";
export * from "./email/index";
export * from "./video/index";
export * from "./proctoring/index";
export * from "./turnitin/index";
export * from "./identity/index";
export * from "./meetings/index";
export * from "./workspace/index";
export * from "./erp/index";
export * from "./scorm/index";
