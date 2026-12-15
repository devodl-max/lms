"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { type AnswerMap, type AnswerValue, type RoomQuestion } from "@/lib/exam/types";

export function isAnswered(q: RoomQuestion, v: AnswerValue | undefined): boolean {
  if (v === undefined || v === null || v === "") return false;
  if (q.type === "long" && typeof v === "string") return v.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim().length > 0;
  if (q.type === "match" && typeof v === "object") return Object.values(v as Record<string, string>).some(Boolean);
  if (q.type === "file_upload" && typeof v === "object") return !!(v as { path?: string }).path;
  return true;
}

export function Palette({ questions, answers, marked, current, onJump }: { questions: RoomQuestion[]; answers: AnswerMap; marked: Set<string>; current: number; onJump: (i: number) => void }) {
  const answered = questions.filter((q) => isAnswered(q, answers[q.id])).length;
  const markedCount = questions.filter((q) => marked.has(q.id)).length;
  return (
    <div className="ssu-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-sm font-semibold">Question palette</div>
        <div className="text-xs text-muted-foreground">{answered}/{questions.length} answered</div>
      </div>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-6">
        {questions.map((q, i) => {
          const a = isAnswered(q, answers[q.id]);
          const m = marked.has(q.id);
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onJump(i)}
              aria-label={`Question ${i + 1}${a ? ", answered" : ", not answered"}${m ? ", marked for review" : ""}`}
              aria-current={i === current ? "true" : undefined}
              className={cn(
                "relative flex h-9 items-center justify-center rounded-md border text-xs font-bold transition-all focus-visible:ring-2 focus-visible:ring-ring",
                a ? "border-green bg-green text-white" : "border-border bg-muted text-muted-foreground",
                m ? "ring-2 ring-gold ring-offset-1" : "",
                i === current ? "scale-110 shadow-md outline outline-2 outline-primary" : "",
              )}
            >
              {i + 1}
              {m ? <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-gold" /> : null}
            </button>
          );
        })}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-1 text-[11px] text-muted-foreground">
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-green" /> Answered ({answered})</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border bg-muted" /> Not answered ({questions.length - answered})</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border ring-2 ring-gold" /> Marked ({markedCount})</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border outline outline-2 outline-primary" /> Current</li>
      </ul>
    </div>
  );
}
