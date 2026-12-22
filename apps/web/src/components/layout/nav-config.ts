import { ADMISSIONS_ENABLED } from "@/lib/features";
import {
  LayoutDashboard, BookOpen, Video, ClipboardList, FileText, MessageSquare, Users, GraduationCap, CalendarDays, Wallet, Award, LifeBuoy,
  Settings, ShieldCheck, Library, ListChecks, BarChart3, Megaphone, UserCog, FolderKanban, FileCheck2, Eye, Gavel, NotebookPen, Bell, Building2, Layers, MessagesSquare, Trophy, Compass, KanbanSquare, Headset, HandHeart, LayoutGrid, LibraryBig, type LucideIcon,
} from "lucide-react";

/** The University's digital library (opens in a new tab). */
export const DIGITAL_LIBRARY_URL = "https://odl.srisriuniversity.edu.in/student-corner/digital-library/";

export type NavItem = { label: string; href: string; icon: LucideIcon; badgeKey?: string };
export type NavGroup = { title?: string; items: NavItem[] };

export const NAV: Record<string, NavGroup[]> = {
  student: [
    { items: [
      { label: "Dashboard", href: "/student", icon: LayoutDashboard },
      { label: "My Progress", href: "/student/progress", icon: Trophy },
      { label: "My Subjects", href: "/student/subjects", icon: BookOpen },
      { label: "Live Classes", href: "/student/classes", icon: Video },
      { label: "Calendar", href: "/student/calendar", icon: CalendarDays },
      { label: "Digital Library", href: DIGITAL_LIBRARY_URL, icon: LibraryBig },
      { label: "Assignments", href: "/student/assignments", icon: ClipboardList },
      { label: "Exams", href: "/student/exams", icon: FileText },
      { label: "Results", href: "/student/results", icon: Award },
    ] },
    { title: "Community", items: [
      { label: "Discussion Forum", href: "/student/forums", icon: MessageSquare },
      { label: "Groups", href: "/student/groups", icon: Users },
      { label: "My Journal", href: "/student/journal", icon: NotebookPen },
      { label: "Mentor", href: "/student/mentor", icon: GraduationCap },
    ] },
    { title: "Account", items: [
      { label: "Announcements", href: "/student/announcements", icon: Megaphone },
      { label: "Fees & Receipts", href: "/student/fees", icon: Wallet },
      { label: "Certificates", href: "/student/certificates", icon: FileCheck2 },
      { label: "Feedback", href: "/student/feedback", icon: ListChecks },
      { label: "LMS Guide", href: "/student/guide", icon: Compass },
      { label: "Helpcenter and Support", href: "/helpcenter", icon: LifeBuoy },
    ] },
  ],
  faculty: [
    { items: [
      { label: "Dashboard", href: "/faculty", icon: LayoutDashboard },
      { label: "My Tasks", href: "/faculty/tasks", icon: KanbanSquare },
      { label: "Students", href: "/faculty/students", icon: Users },
      { label: "Calendar", href: "/faculty/calendar", icon: CalendarDays },
      { label: "My Subjects", href: "/faculty/subjects", icon: BookOpen },
      { label: "Question Bank", href: "/faculty/questions", icon: Library },
      { label: "Quizzes", href: "/faculty/quizzes", icon: ListChecks },
      { label: "Assignments", href: "/faculty/assignments", icon: ClipboardList },
      { label: "Question Papers", href: "/faculty/question-papers", icon: FileText },
    ] },
    { title: "Teach", items: [
      { label: "Class Sessions", href: "/faculty/sessions", icon: Video },
      { label: "Evaluation", href: "/faculty/evaluation", icon: Gavel },
      { label: "Doubts", href: "/faculty/doubts", icon: MessagesSquare },
      { label: "Discussion Forum", href: "/faculty/forums", icon: MessageSquare },
      { label: "Groups", href: "/faculty/groups", icon: Users },
      { label: "Announcements", href: "/faculty/announcements", icon: Megaphone },
      { label: "Analytics", href: "/faculty/analytics", icon: BarChart3 },
      { label: "LMS Guide", href: "/faculty/guide", icon: Compass },
      { label: "Helpcenter and Support", href: "/helpcenter", icon: LifeBuoy },
    ] },
  ],
  admin: [
    { items: [
      { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
      ...(ADMISSIONS_ENABLED ? [{ label: "Admissions", href: "/admin/admissions", icon: FolderKanban }] : []),
      { label: "Students", href: "/admin/students", icon: Users },
      { label: "Learner analytics", href: "/admin/analytics", icon: BarChart3 },
      { label: "Programs", href: "/admin/programs", icon: Layers },
      { label: "Course Coverage", href: "/admin/coverage", icon: LayoutGrid },
      { label: "Batches", href: "/admin/batches", icon: Building2 },
      { label: "Timetable", href: "/admin/timetable", icon: CalendarDays },
    ] },
    { title: "Operations", items: [
      { label: "Exams", href: "/admin/exams", icon: FileText },
      { label: "Question Papers", href: "/admin/question-papers", icon: FileCheck2 },
      { label: "Results & Promotion", href: "/admin/results", icon: Award },
      { label: "Grace Marks", href: "/admin/results/grace", icon: HandHeart },
      { label: "Faculty Tasks", href: "/admin/tasks", icon: KanbanSquare },
      { label: "Fees & Refunds", href: "/admin/fees", icon: Wallet },
      { label: "Mentors", href: "/admin/mentors", icon: GraduationCap },
      { label: "Users & Roles", href: "/admin/users", icon: UserCog },
      { label: "Announcements", href: "/admin/announcements", icon: Megaphone },
    ] },
    { title: "Governance", items: [
      { label: "Reports", href: "/admin/reports", icon: BarChart3 },
      { label: "Compliance check", href: "/admin/compliance", icon: ShieldCheck },
      { label: "Audit Logs", href: "/admin/audit", icon: Eye },
      { label: "Support Tickets", href: "/admin/support", icon: LifeBuoy },
      { label: "Settings", href: "/admin/settings", icon: Settings },
    ] },
  ],
  mentor: [
    { items: [
      { label: "Dashboard", href: "/mentor", icon: LayoutDashboard },
      { label: "My Learners", href: "/mentor/learners", icon: Users },
      { label: "Interactions", href: "/mentor/interactions", icon: NotebookPen },
      { label: "Messages", href: "/mentor/messages", icon: MessagesSquare },
      { label: "Group Chat", href: "/mentor/chat", icon: MessageSquare },
      { label: "Sessions", href: "/mentor/sessions", icon: Video },
      { label: "Helpcenter and Support", href: "/helpcenter", icon: LifeBuoy },
    ] },
  ],
  evaluator: [
    { items: [
      { label: "Dashboard", href: "/evaluator", icon: LayoutDashboard },
      { label: "Question Papers", href: "/evaluator/papers", icon: FileCheck2 },
      { label: "Assigned Scripts", href: "/evaluator/scripts", icon: FileText },
      { label: "Helpcenter and Support", href: "/helpcenter", icon: LifeBuoy },
    ] },
  ],
  helpdesk: [
    { items: [
      { label: "Ticket Queue", href: "/helpdesk", icon: Headset },
      { label: "Helpcenter", href: "/helpcenter", icon: LifeBuoy },
    ] },
  ],
  proctor: [
    { items: [
      { label: "Live Monitor", href: "/proctor", icon: Eye },
      { label: "Incidents", href: "/proctor/incidents", icon: ShieldCheck },
    ] },
  ],
};

export const COMMON_BOTTOM: NavItem[] = [
  { label: "Notifications", href: "/me/notifications", icon: Bell, badgeKey: "notifications" },
];
