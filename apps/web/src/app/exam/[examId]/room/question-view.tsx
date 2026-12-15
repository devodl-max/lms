"use client";
import * as React from "react";
import { Bold, FileUp, Italic, List, ListOrdered, Loader2, Underline, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { optionLabel, optionValue, type AnswerValue, type FileAnswer, type RoomQuestion } from "@/lib/exam/types";

type Props = { q: RoomQuestion; value: AnswerValue | undefined; onChange: (v: AnswerValue) => void; attemptId: string; disabled?: boolean };

export function QuestionView(props: Props) {
  switch (props.q.type) {
    case "mcq":
    case "true_false":
      return <Choice {...props} />;
    case "match":
      return <Match {...props} />;
    case "short":
      return <Short {...props} />;
    case "long":
      return <RichText {...props} />;
    case "file_upload":
      return <FileUpload {...props} />;
    default:
      return <p className="text-sm text-muted-foreground">Unsupported question type.</p>;
  }
}

function Choice({ q, value, onChange, disabled }: Props) {
  const options = q.body.options ?? [];
  const current = typeof value === "boolean" ? String(value) : typeof value === "string" ? value : "";
  return (
    <div role="radiogroup" aria-label="Options" className="grid gap-2">
      {options.map((o, i) => {
        const v = optionValue(o);
        const selected = current === v;
        return (
          <button
            key={v || i}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(q.type === "true_false" && (v === "true" || v === "false") ? v === "true" : v)}
            className={cn("flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring", selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "bg-card hover:bg-muted/50")}
          >
            <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold uppercase", selected ? "border-primary bg-primary text-white" : "bg-muted")}>{String.fromCharCode(65 + i)}</span>
            <span>{optionLabel(o)}</span>
          </button>
        );
      })}
    </div>
  );
}

function Match({ q, value, onChange, disabled }: Props) {
  const pairs = q.body.pairs ?? [];
  const right = q.rightOptions ?? pairs.map((p) => p.right);
  const current = (value && typeof value === "object" && !("path" in value) ? value : {}) as Record<string, string>;
  return (
    <div className="grid gap-2">
      {pairs.map((p, i) => (
        <div key={p.left} className="grid items-center gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[1fr_auto_1fr]">
          <div className="text-sm font-medium"><span className="mr-2 text-xs text-muted-foreground">{i + 1}.</span>{p.left}</div>
          <span className="hidden text-muted-foreground sm:block">→</span>
          <Select aria-label={`Match for ${p.left}`} value={current[p.left] ?? ""} disabled={disabled} onChange={(e) => onChange({ ...current, [p.left]: e.target.value })}>
            <option value="">Select…</option>
            {right.map((r, k) => (
              <option key={k} value={r}>{String.fromCharCode(65 + k)}. {r}</option>
            ))}
          </Select>
        </div>
      ))}
    </div>
  );
}

function Short({ value, onChange, disabled }: Props) {
  const v = typeof value === "string" ? value : "";
  return (
    <div>
      <Textarea value={v} disabled={disabled} maxLength={1500} rows={4} placeholder="Type your answer (1–3 sentences)…" aria-label="Short answer" onChange={(e) => onChange(e.target.value)} />
      <div className="mt-1 text-right text-[11px] text-muted-foreground">{v.length}/1500</div>
    </div>
  );
}

/** Minimal rich-text editor (bold/italic/underline/lists) backed by contenteditable; stores HTML. */
function RichText({ q, value, onChange, disabled }: Props) {
  const ref = React.useRef<HTMLDivElement>(null);
  const html = typeof value === "string" ? value : "";
  React.useEffect(() => {
    if (ref.current && ref.current.innerHTML !== html && document.activeElement !== ref.current) ref.current.innerHTML = html;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id]);
  const exec = (cmd: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false);
    onChange(ref.current?.innerHTML ?? "");
  };
  const words = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim().split(/\s+/).filter(Boolean).length;
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center gap-1 border-b p-1.5">
        {[
          { c: "bold", I: Bold, l: "Bold" },
          { c: "italic", I: Italic, l: "Italic" },
          { c: "underline", I: Underline, l: "Underline" },
          { c: "insertUnorderedList", I: List, l: "Bullet list" },
          { c: "insertOrderedList", I: ListOrdered, l: "Numbered list" },
        ].map(({ c, I, l }) => (
          <button key={c} type="button" aria-label={l} title={l} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => exec(c)} className="rounded-md p-1.5 hover:bg-muted"><I className="h-4 w-4" /></button>
        ))}
        <span className="ml-auto text-[11px] text-muted-foreground">{words} words</span>
      </div>
      <div
        ref={ref}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Long answer"
        className="prose prose-sm min-h-[220px] max-w-none p-3 text-sm focus:outline-none [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
        onInput={(e) => onChange((e.currentTarget as HTMLDivElement).innerHTML.slice(0, 60000))}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
        }}
      />
    </div>
  );
}

function FileUpload({ q, value, onChange, attemptId, disabled }: Props) {
  const [busy, setBusy] = React.useState(false);
  const file = value && typeof value === "object" && "path" in value ? (value as FileAnswer) : null;
  async function upload(f: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("attemptId", attemptId);
      fd.append("kind", "answer");
      fd.append("questionId", q.id);
      fd.append("file", f);
      const res = await fetch("/api/exam/upload", { method: "POST", body: fd });
      const json = (await res.json()) as FileAnswer & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      onChange({ path: json.path, name: json.name, size: json.size, type: json.type });
      toast.success("File uploaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      {file ? (
        <div className="flex items-center gap-3 rounded-xl border border-green/40 bg-green/5 p-3 text-sm">
          <FileUp className="h-5 w-5 text-green" />
          <div className="min-w-0 flex-1"><div className="truncate font-medium">{file.name}</div><div className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(0)} KB · uploaded</div></div>
          <Button variant="ghost" size="icon-sm" aria-label="Remove file" disabled={disabled} onClick={() => onChange(null)}><X /></Button>
        </div>
      ) : null}
      <label className={cn("flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center text-sm", disabled ? "opacity-50" : "bg-muted/40 hover:bg-muted")}>
        {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <FileUp className="h-6 w-6 text-muted-foreground" />}
        <span className="font-medium">{file ? "Replace file" : "Upload your answer file"}</span>
        <span className="text-xs text-muted-foreground">PDF, DOC/DOCX, images, TXT or ZIP · max 10 MB</span>
        <input type="file" className="sr-only" disabled={disabled || busy} accept=".pdf,.doc,.docx,.txt,.zip,image/*" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </label>
    </div>
  );
}
