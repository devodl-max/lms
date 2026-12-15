import { inflateSync } from "node:zlib";

/** All text a PDF draws: the raw bytes plus every Flate-decoded stream (pdf-lib compresses content streams). */
export function pdfText(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  const parts = [raw];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    try {
      parts.push(inflateSync(bytes.subarray(start, end)).toString("latin1"));
    } catch {
      /* not a flate stream */
    }
  }
  return parts.join("\n");
}

/** True when the PDF draws `text` (pdf-lib writes standard-font text as hex strings). */
export function pdfContains(bytes: Buffer, text: string): boolean {
  const all = pdfText(bytes);
  return all.includes(text) || all.toUpperCase().includes(Buffer.from(text, "latin1").toString("hex").toUpperCase());
}
