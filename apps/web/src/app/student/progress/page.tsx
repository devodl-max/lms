import type { Metadata } from "next";
import { Sparkles } from "lucide-react";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/blocks";
import { requireRole } from "@/lib/auth";
import { learnerInsights } from "@/lib/insights/learner";
import { LearnerView } from "@/components/insights/learner-view";

export const metadata: Metadata = { title: "My progress" };
export const dynamic = "force-dynamic";

export default async function MyProgressPage() {
  const user = await requireRole("student");
  const d = await learnerInsights(user.id, false);
  if (!d) redirect("/student");
  return (
    <div>
      <PageHeader title="My progress" subtitle="Your level, streak, badges and learning pattern, with tips on who can help." icon={Sparkles} />
      <LearnerView d={d} audience="student" />
    </div>
  );
}
