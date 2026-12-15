"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { markItemDone } from "@/app/student/subjects/actions";

/** Toggle for notes, PDFs and readings: they count towards progress once the learner marks them done. */
export function MarkDone({ contentItemId, initial, readOnly }: { contentItemId: string; initial: boolean; readOnly?: boolean }) {
  const [done, setDone] = React.useState(initial);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const router = useRouter();
  if (readOnly) return done ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-green"><CheckCircle2 className="h-3.5 w-3.5" /> Done</span> : null;
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <Button
        type="button"
        size="sm"
        variant={done ? "success" : "outline"}
        aria-pressed={done}
        loading={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await markItemDone(contentItemId, !done);
            if (r.ok) {
              setDone(!done);
              router.refresh();
            } else setError(r.error ?? "Could not save.");
          })
        }
      >
        {done ? <CheckCircle2 /> : <Circle />} {done ? "Done" : "Mark as done"}
      </Button>
      {error ? <span role="alert" className="text-[11px] text-destructive">{error}</span> : null}
    </span>
  );
}
