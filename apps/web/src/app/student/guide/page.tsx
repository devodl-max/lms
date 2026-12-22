import type { Metadata } from "next";
import { Compass, LogIn, BookOpen, PlayCircle, MessagesSquare, ListChecks, Video, ClipboardList, FileText, IdCard, ShieldCheck, Award, Rocket, GraduationCap, CalendarDays, LifeBuoy, Sparkles, LibraryBig } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { requireRole } from "@/lib/auth";
import { questsFor } from "@/lib/guide";
import { GuideView } from "@/components/guide/guide-view";
import { DIGITAL_LIBRARY_URL } from "@/components/layout/nav-config";

export const metadata: Metadata = { title: "LMS Guide" };
export const dynamic = "force-dynamic";

export default async function StudentGuidePage() {
  const user = await requireRole("student");
  const quests = await questsFor("student", user.id);
  return (
    <div>
      <PageHeader title="LMS Guide" subtitle="Nine quick quests to get comfortable. Each one ticks itself off." icon={Compass} />
      <GuideView quests={quests} flowTitle="Your semester at a glance"
        flow={[{ icon: LogIn, label: "Sign in" }, { icon: BookOpen, label: "Read the e-material" }, { icon: PlayCircle, label: "Watch videos" }, { icon: MessagesSquare, label: "Discuss" }, { icon: ListChecks, label: "Self-assess" }, { icon: Video, label: "Live classes" }, { icon: ClipboardList, label: "Assignments" }, { icon: FileText, label: "Register for exams" }, { icon: IdCard, label: "Hall ticket" }, { icon: ShieldCheck, label: "Proctored exam" }, { icon: Award, label: "Results" }, { icon: Rocket, label: "Next semester" }, { icon: GraduationCap, label: "Degree" }]}
        tips={[
          { icon: Sparkles, title: "My progress", text: "Level, streak, badges and who to talk to.", href: "/student/progress" },
          { icon: CalendarDays, title: "Calendar", text: "Classes, quizzes, exams and holidays in one place.", href: "/student/calendar" },
          { icon: LibraryBig, title: "Digital library", text: "E-books and journals from the university.", href: DIGITAL_LIBRARY_URL },
          { icon: LifeBuoy, title: "Helpcenter", text: "Raise a request and track it to the end.", href: "/helpcenter" },
        ]} />
    </div>
  );
}
