import { resolveEmail } from "./email/index";
import { resolveErp } from "./erp/index";
import { resolveIdentity } from "./identity/index";
import { resolveMeetings } from "./meetings/index";
import { resolvePayment } from "./payment/index";
import { resolveProctoring } from "./proctoring/index";
import { scorm } from "./scorm/index";
import { resolveSms } from "./sms/index";
import { resolveTurnitin } from "./turnitin/index";
import { resolveVideo, resolveVideoBackup } from "./video/index";
import { resolveWorkspace } from "./workspace/index";

import type { EmailAdapter } from "./email/types";
import type { ErpAdapter } from "./erp/types";
import type { IdentityAdapter } from "./identity/types";
import type { MeetingsAdapter } from "./meetings/types";
import type { PaymentAdapter } from "./payment/types";
import type { ProctoringAdapter } from "./proctoring/types";
import type { ScormAdapter } from "./scorm/types";
import type { SmsAdapter } from "./sms/types";
import type { TurnitinAdapter } from "./turnitin/types";
import type { VideoAdapter } from "./video/types";
import type { WorkspaceAdapter } from "./workspace/types";

export interface AdapterMap {
  payment: PaymentAdapter;
  sms: SmsAdapter;
  email: EmailAdapter;
  video: VideoAdapter;
  videoBackup: VideoAdapter;
  proctoring: ProctoringAdapter;
  turnitin: TurnitinAdapter;
  identity: IdentityAdapter;
  meetings: MeetingsAdapter;
  workspace: WorkspaceAdapter;
  erp: ErpAdapter;
  scorm: ScormAdapter;
}

export type AdapterName = keyof AdapterMap;

export const ADAPTER_ENV: Record<AdapterName, string | null> = {
  payment: "ADAPTER_PAYMENT",
  sms: "ADAPTER_SMS",
  email: "ADAPTER_EMAIL",
  video: "ADAPTER_VIDEO",
  videoBackup: "ADAPTER_VIDEO_BACKUP",
  proctoring: "ADAPTER_PROCTORING",
  turnitin: "ADAPTER_TURNITIN",
  identity: "ADAPTER_IDENTITY",
  meetings: "ADAPTER_MEETINGS",
  workspace: "ADAPTER_WORKSPACE",
  erp: "ADAPTER_ERP",
  scorm: null,
};

const resolvers: { [K in AdapterName]: () => AdapterMap[K] } = {
  payment: resolvePayment,
  sms: resolveSms,
  email: resolveEmail,
  video: resolveVideo,
  videoBackup: resolveVideoBackup,
  proctoring: resolveProctoring,
  turnitin: resolveTurnitin,
  identity: resolveIdentity,
  meetings: resolveMeetings,
  workspace: resolveWorkspace,
  erp: resolveErp,
  scorm: () => scorm,
};

const cache: Partial<AdapterMap> = {};

/** Resolve one adapter from its ADAPTER_* env var (cached after first call). */
export function getAdapter<K extends AdapterName>(name: K): AdapterMap[K] {
  const hit = cache[name];
  if (hit) return hit as AdapterMap[K];
  const resolver = resolvers[name];
  if (!resolver) throw new Error(`[adapters] unknown adapter "${String(name)}"`);
  const instance = resolver();
  cache[name] = instance;
  return instance;
}

/** Forget cached instances (tests that flip ADAPTER_* at runtime). */
export function resetAdapters(): void {
  for (const k of Object.keys(cache) as AdapterName[]) delete cache[k];
}

/** Which implementation each adapter currently resolves to, for the admin integrations page. */
export function adapterStatus(): Array<{ name: AdapterName; env: string | null; impl: string; mock: boolean }> {
  return (Object.keys(resolvers) as AdapterName[]).map((name) => {
    const impl = getAdapter(name).name;
    return { name, env: ADAPTER_ENV[name], impl, mock: impl === "mock" };
  });
}

/**
 * Lazy singleton: `adapters.payment` resolves on first access, so importing this module never
 * reads env vars or validates credentials until an adapter is actually used.
 */
export const adapters: Readonly<AdapterMap> = new Proxy({} as AdapterMap, {
  get(_target, prop) {
    if (typeof prop !== "string" || !(prop in resolvers)) return undefined;
    return getAdapter(prop as AdapterName);
  },
  has(_target, prop) {
    return typeof prop === "string" && prop in resolvers;
  },
  ownKeys() {
    return Object.keys(resolvers);
  },
  getOwnPropertyDescriptor(_target, prop) {
    if (typeof prop !== "string" || !(prop in resolvers)) return undefined;
    return { enumerable: true, configurable: true, value: getAdapter(prop as AdapterName) };
  },
});
