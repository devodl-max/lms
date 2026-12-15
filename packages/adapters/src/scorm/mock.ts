import { randomUUID } from "node:crypto";
import { mockLog } from "../mock-log";
import type { ScormAdapter, ScormManifest, XapiStatement, XapiStatementInput, XapiVerbId } from "./types";

const ADL = "http://adlnet.gov/expapi/verbs/";
const VERBS: Record<XapiVerbId, string> = {
  initialized: `${ADL}initialized`,
  launched: `${ADL}launched`,
  attempted: `${ADL}attempted`,
  progressed: `${ADL}progressed`,
  completed: `${ADL}completed`,
  passed: `${ADL}passed`,
  failed: `${ADL}failed`,
  answered: `${ADL}answered`,
  experienced: `${ADL}experienced`,
  terminated: `${ADL}terminated`,
};

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i")) ?? tag.match(new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, "i"));
  return m?.[1];
}

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

/**
 * Regex-based imsmanifest.xml parse (no DOM in Node). Handles SCORM 1.2 and 2004: first
 * organization's title, the first item with an identifierref, and that resource's href
 * (plus the resource's xml:base / the manifest's xml:base when present).
 */
export function parseManifest(xmlText: string): ScormManifest {
  const xml = xmlText.replace(/<!--[\s\S]*?-->/g, "");

  let version: ScormManifest["version"] = "unknown";
  const schemaVersion = xml.match(/<(?:\w+:)?schemaversion>\s*([^<]+)\s*<\/(?:\w+:)?schemaversion>/i)?.[1]?.trim();
  if (schemaVersion?.startsWith("1.2")) version = "1.2";
  else if (schemaVersion && /2004|CAM/i.test(schemaVersion)) version = "2004";
  else if (/adlcp_rootv1p2/i.test(xml)) version = "1.2";
  else if (/adlcp_v1p3|imsss|adlseq/i.test(xml)) version = "2004";

  const orgBlock = xml.match(/<(?:\w+:)?organization\b[^>]*>([\s\S]*?)<\/(?:\w+:)?organization>/i);
  const orgTag = xml.match(/<(?:\w+:)?organization\b[^>]*>/i)?.[0] ?? "";
  const organization = attr(orgTag, "identifier");
  const orgInner = orgBlock?.[1] ?? "";
  const orgTitle = orgInner.match(/^\s*<(?:\w+:)?title>([\s\S]*?)<\/(?:\w+:)?title>/i)?.[1];

  // First item that launches something.
  let identifierref: string | undefined;
  let itemTitle: string | undefined;
  const itemRe = /<(?:\w+:)?item\b([^>]*)>([\s\S]*?)(?=<(?:\w+:)?item\b|<\/(?:\w+:)?item>)/gi;
  let im: RegExpExecArray | null;
  while ((im = itemRe.exec(orgInner))) {
    const ref = attr(im[1]!, "identifierref");
    if (ref) {
      identifierref = ref;
      itemTitle = im[2]!.match(/<(?:\w+:)?title>([\s\S]*?)<\/(?:\w+:)?title>/i)?.[1];
      break;
    }
  }

  const manifestBase = attr(xml.match(/<(?:\w+:)?manifest\b[^>]*>/i)?.[0] ?? "", "xml:base") ?? "";
  const resourcesBase = attr(xml.match(/<(?:\w+:)?resources\b[^>]*>/i)?.[0] ?? "", "xml:base") ?? "";

  let launchFile = "";
  const resRe = /<(?:\w+:)?resource\b([^>]*)>/gi;
  let rm: RegExpExecArray | null;
  let fallback: string | undefined;
  while ((rm = resRe.exec(xml))) {
    const t = rm[1]!;
    const href = attr(t, "href");
    if (!href) continue;
    const isSco = /scormtype\s*=\s*["']sco["']/i.test(t);
    if (!fallback || isSco) fallback = fallback && !isSco ? fallback : href;
    if (identifierref && attr(t, "identifier") === identifierref) {
      launchFile = (attr(t, "xml:base") ?? "") + href;
      break;
    }
  }
  if (!launchFile) launchFile = fallback ?? "index.html";
  launchFile = (manifestBase + resourcesBase + launchFile).replace(/\\/g, "/").replace(/^\.?\//, "");

  const title = decode(orgTitle ?? itemTitle ?? attr(xml.match(/<(?:\w+:)?manifest\b[^>]*>/i)?.[0] ?? "", "identifier") ?? "SCORM package");
  return { title, launchFile, version, organization };
}

export function xapiStatement(input: XapiStatementInput): XapiStatement {
  const verb = typeof input.verb === "string" ? { id: VERBS[input.verb], display: { "en-US": input.verb } } : input.verb;
  const actor: Record<string, unknown> = { objectType: "Agent" };
  if (input.actor.name) actor.name = input.actor.name;
  if (input.actor.account) actor.account = input.actor.account;
  else if (input.actor.mbox) actor.mbox = input.actor.mbox.startsWith("mailto:") ? input.actor.mbox : `mailto:${input.actor.mbox}`;
  const object: Record<string, unknown> = { objectType: "Activity", id: input.object.id };
  const definition: Record<string, unknown> = {};
  if (input.object.name) definition.name = { "en-US": input.object.name };
  if (input.object.description) definition.description = { "en-US": input.object.description };
  definition.type = input.object.type ?? "http://adlnet.gov/expapi/activities/module";
  object.definition = definition;
  return {
    id: randomUUID(),
    actor,
    verb,
    object,
    result: input.result,
    context: input.context,
    timestamp: input.timestamp ?? new Date().toISOString(),
    version: "1.0.3",
  };
}

const stored: XapiStatement[] = [];

export const scorm: ScormAdapter = {
  name: "scorm",
  parseManifest,
  xapiStatement,
  async sendXapi(statement: XapiStatement) {
    stored.push(statement);
    if (stored.length > 500) stored.splice(0, stored.length - 500);
    mockLog("scorm", "sendXapi", `${statement.verb.display["en-US"] ?? statement.verb.id} ${statement.object.id}`, statement);
    return { id: statement.id, stored: true };
  },
};

/** In-memory LRS contents (mock only). */
export function getXapiStatements(): XapiStatement[] {
  return stored.slice();
}
