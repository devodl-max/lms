"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { registerForSchedule } from "../actions";

export function RegisterButton({ scheduleId, examCount }: { scheduleId: string; examCount: number }) {
  const [pending, start] = React.useTransition();
  const router = useRouter();
  return (
    <Button
      variant="gold"
      loading={pending}
      onClick={() =>
        start(async () => {
          const r = await registerForSchedule({ scheduleId });
          if (r.ok) {
            toast.success(r.message);
            router.refresh();
          } else toast.error(r.error);
        })
      }
    >
      <ClipboardCheck /> Register for {examCount} exam{examCount === 1 ? "" : "s"}
    </Button>
  );
}
