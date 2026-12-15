/**
 * Tiny dependency-free Markdown -> HTML renderer for policy/help documents.
 * Supports: headings, paragraphs, bold/italic/inline code, links, ordered/unordered lists,
 * blockquotes, horizontal rules, fenced code and simple pipe tables. Everything is HTML-escaped first.
 */
export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function inline(s: string) {
  let out = escapeHtml(s);
  out = out.replace(/`([^`]+)`/g, '<code class="rounded bg-muted px-1 py-0.5 text-[0.9em]">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*|mailto:[^)\s]+)\)/g, '<a class="text-primary underline underline-offset-2" href="$2">$1</a>');
  return out;
}

export function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const html: string[] = [];
  let i = 0;
  const para: string[] = [];
  const flushPara = () => {
    if (para.length) {
      html.push(`<p class="my-3 leading-relaxed">${inline(para.join(" "))}</p>`);
      para.length = 0;
    }
  };
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) {
      flushPara();
      i++;
      continue;
    }
    // fenced code
    if (t.startsWith("```")) {
      flushPara();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      html.push(`<pre class="my-3 overflow-x-auto rounded-xl bg-ink p-4 text-xs text-white"><code>${escapeHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }
    // headings
    const h = /^(#{1,6})\s+(.*)$/.exec(t);
    if (h) {
      flushPara();
      const level = h[1].length;
      const cls = level === 1 ? "font-display text-3xl font-semibold mt-6 mb-3" : level === 2 ? "font-display text-2xl font-semibold mt-8 mb-2 text-maroon" : level === 3 ? "font-display text-xl font-semibold mt-6 mb-2" : "font-semibold mt-4 mb-1";
      html.push(`<h${level} class="${cls}">${inline(h[2])}</h${level}>`);
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      flushPara();
      html.push('<hr class="my-6 border-border" />');
      i++;
      continue;
    }
    // table
    if (t.startsWith("|") && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].trim())) {
      flushPara();
      const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(t);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(cells(lines[i]));
        i++;
      }
      const thead = head.map((c) => `<th class="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">${inline(c)}</th>`).join("");
      const tbody = rows.map((r) => `<tr class="border-t">${r.map((c) => `<td class="px-3 py-2 align-top">${inline(c)}</td>`).join("")}</tr>`).join("");
      html.push(`<div class="my-4 overflow-x-auto rounded-xl border bg-card"><table class="w-full text-sm"><thead class="bg-muted/60"><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`);
      continue;
    }
    // blockquote
    if (t.startsWith(">")) {
      flushPara();
      const buf: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        buf.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      html.push(`<blockquote class="my-4 rounded-r-xl border-l-4 border-gold bg-sand/50 px-4 py-3 text-sm">${renderMarkdown(buf.join("\n"))}</blockquote>`);
      continue;
    }
    // lists
    const ul = /^[-*+]\s+(.*)$/.exec(t);
    const ol = /^\d+[.)]\s+(.*)$/.exec(t);
    if (ul || ol) {
      flushPara();
      const ordered = !!ol;
      const items: string[] = [];
      while (i < lines.length) {
        const m = ordered ? /^\d+[.)]\s+(.*)$/.exec(lines[i].trim()) : /^[-*+]\s+(.*)$/.exec(lines[i].trim());
        if (!m) break;
        let item = m[1];
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s/.test(lines[i])) {
          item += " " + lines[i].trim();
          i++;
        }
        const task = /^\[( |x)\]\s+(.*)$/i.exec(item);
        if (task) {
          const done = task[1].toLowerCase() === "x";
          items.push(`<li class="flex items-start gap-2"><span class="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${done ? "bg-green text-white" : "bg-card"} text-[10px]">${done ? "&#10003;" : ""}</span><span>${inline(task[2])}</span></li>`);
        } else {
          items.push(`<li>${inline(item)}</li>`);
        }
      }
      html.push(ordered ? `<ol class="my-3 list-decimal space-y-1 pl-6">${items.join("")}</ol>` : `<ul class="my-3 list-disc space-y-1 pl-6">${items.join("")}</ul>`);
      continue;
    }
    para.push(t);
    i++;
  }
  flushPara();
  return html.join("\n");
}

/** Strip Markdown syntax for previews. */
export function mdToText(md: string, max = 160) {
  const s = md.replace(/[#>*_`|]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}
