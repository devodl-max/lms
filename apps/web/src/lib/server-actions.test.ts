import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// A "use server" module may export only async functions; anything else breaks every action in the file at runtime
// (found in Stage 8: exported zod schemas silently disabled faculty grading, quizzes and papers).
function* walk(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) yield p;
  }
}

describe('"use server" modules', () => {
  it("export only async functions (and types)", () => {
    const bad: string[] = [];
    for (const file of walk(path.join(__dirname, ".."))) {
      const src = fs.readFileSync(file, "utf8");
      if (!/^\s*["']use server["'];?/.test(src)) continue;
      src.split("\n").forEach((line, i) => {
        if (/^export\s+(const|let|var|class|enum|default|function\s|\{)/.test(line)) bad.push(`${path.relative(process.cwd(), file)}:${i + 1}  ${line.trim().slice(0, 60)}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
