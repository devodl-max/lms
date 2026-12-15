export interface ScormManifest {
  title: string;
  /** Path of the launch file relative to the package root (e.g. "index.html" or "shared/launch.html?x=1"). */
  launchFile: string;
  /** "1.2", "2004" or "unknown". */
  version: "1.2" | "2004" | "unknown";
  /** Identifier of the default organization, when present. */
  organization?: string;
}

export interface XapiActor {
  name?: string;
  mbox?: string;
  /** Preferred: {homePage, name} keyed to the LMS user id. */
  account?: { homePage: string; name: string };
}

export type XapiVerbId =
  | "initialized"
  | "launched"
  | "attempted"
  | "progressed"
  | "completed"
  | "passed"
  | "failed"
  | "answered"
  | "experienced"
  | "terminated";

export interface XapiObject {
  id: string;
  name?: string;
  description?: string;
  type?: string;
}

export interface XapiResult {
  score?: { scaled?: number; raw?: number; min?: number; max?: number };
  success?: boolean;
  completion?: boolean;
  /** ISO 8601 duration, e.g. PT5M. */
  duration?: string;
  response?: string;
  extensions?: Record<string, unknown>;
}

export interface XapiStatementInput {
  actor: XapiActor;
  verb: XapiVerbId | { id: string; display: Record<string, string> };
  object: XapiObject;
  result?: XapiResult;
  context?: Record<string, unknown>;
  timestamp?: string;
}

export interface XapiStatement {
  id: string;
  actor: Record<string, unknown>;
  verb: { id: string; display: Record<string, string> };
  object: Record<string, unknown>;
  result?: XapiResult;
  context?: Record<string, unknown>;
  timestamp: string;
  version: "1.0.3";
}

export interface ScormAdapter {
  readonly name: "scorm";
  parseManifest(xmlText: string): ScormManifest;
  xapiStatement(input: XapiStatementInput): XapiStatement;
  sendXapi(statement: XapiStatement): Promise<{ id: string; stored: boolean }>;
}
