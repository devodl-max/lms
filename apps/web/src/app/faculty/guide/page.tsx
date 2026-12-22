import type { Metadata } from "next";
import { Compass, Upload, ListChecks, Target, FileCheck2, ClipboardCheck, ShieldCheck, Lock, Video, MessagesSquare, Gavel, Award, KanbanSquare, Users, CalendarDays, LifeBuoy } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { requireFaculty } from "@/lib/faculty/guard";
import { questsFor } from "@/lib/guide";
import { GuideView } from "@/components/guide/guide-view";

export const metadata: Metadata = { title: "LMS Guide" };
export const dynamic = "force-dynamic";

export default async function FacultyGuidePage() {
  const user = await requireFaculty();
  const quests = await questsFor("faculty", user.id);
  return (
    <div>
      <PageHeader title="LMS Guide" subtitle="Eight quests that cover a teacher's semester. Each one ticks itself off." icon={Compass} />
      <GuideView quests={quests} flowTitle="From content to results"
        flow={[{ icon: Upload, label: "Upload content" }, { icon: Target, label: "CO / PO" }, { icon: ListChecks, label: "Quizzes" }, { icon: Video, label: "Live classes" }, { icon: MessagesSquare, label: "Forums and doubts" }, { icon: FileCheck2, label: "Set paper" }, { icon: ClipboardCheck, label: "Evaluator checks" }, { icon: ShieldCheck, label: "Super admin approves" }, { icon: Lock, label: "Sealed for the exam" }, { icon: Gavel, label: "Mark scripts" }, { icon: Award, label: "Results" }]}
        tips={[
          { icon: KanbanSquare, title: "My tasks", text: "Default, recurring and admin tasks; doubts and tickets land here too.", href: "/faculty/tasks" },
          { icon: Users, title: "My students", text: "Pick a programme, open a learner, advise the mentor.", href: "/faculty/students" },
          { icon: CalendarDays, title: "Calendar", text: "Your classes, exams, quizzes and holidays.", href: "/faculty/calendar" },
          { icon: LifeBuoy, title: "Helpcenter", text: "Tickets from your learners and your own requests.", href: "/helpcenter" },
        ]} />
    </div>
  );
}
