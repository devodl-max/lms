import { ADMISSIONS_ENABLED } from "@/lib/features";
import {
  LayoutDashboard, BookOpen, Video, ClipboardList, FileText, MessageSquare, Users, GraduationCap, CalendarDays, Wallet, Award, LifeBuoy, Map,
  Settings, ShieldCheck, Library, ListChecks, BarChart3, Megaphone, UserCog, FolderKanban, FileCheck2, Eye, Gavel, NotebookPen, Bell, Building2, Layers, MessagesSquare, type LucideIcon,
} from "lucide-react";

export type NavItem = { label: string; href: string; icon: LucideIcon; badgeKey?: string };
export type NavGroup = { title?: string; items: NavItem[] };

export const NAV: Record<string, NavGroup[]> = {
  student: [
    { items: [
      { label: "Dashboard", href: "/student", icon: LayoutDashboard },
      { label: "My Subjects", href: "/student/subjects", icon: BookOpen },
      { label: "Live Classes", href: "/student/classes", icon: Video },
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
      { label: "Calendar", href: "/student/calendar", icon: CalendarDays },
      { label: "Certificates", href: "/student/certificates", icon: FileCheck2 },
      { label: "Help & Study Flow", href: "/help", icon: LifeBuoy },
      { label: "Feedback", href: "/student/feedback", icon: ListChecks },
      { label: "Support", href: "/student/support", icon: LifeBuoy },
    ] },
  ],
  faculty: [
    { items: [
      { label: "Dashboard", href: "/faculty", icon: LayoutDashboard },
      { label: "My Subjects", href: "/faculty/subjects", icon: BookOpen },
      { label: "Question Bank", href: "/faculty/questions", icon: Library },
      { label: "Quizzes", href: "/faculty/quizzes", icon: ListChecks },
      { label: "Assignments", href: "/faculty/assignments", icon: ClipboardList },
      { label: "Papers", href: "/faculty/papers", icon: FileText },
    ] },
    { title: "Teach", items: [
      { label: "Class Sessions", href: "/faculty/sessions", icon: Video },
      { label: "Evaluation", href: "/faculty/evaluation", icon: Gavel },
      { label: "Doubts", href: "/faculty/doubts", icon: MessagesSquare },
      { label: "Discussion Forum", href: "/faculty/forums", icon: MessageSquare },
      { label: "Groups", href: "/faculty/groups", icon: Users },
      { label: "Announcements", href: "/faculty/announcements", icon: Megaphone },
      { label: "Analytics", href: "/faculty/analytics", icon: BarChart3 },
    ] },
  ],
  admin: [
    { items: [
      { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
      ...(ADMISSIONS_ENABLED ? [{ label: "Admissions", href: "/admin/admissions", icon: FolderKanban }] : []),
      { label: "Students", href: "/admin/students", icon: Users },
      { label: "Learner analytics", href: "/admin/analytics", icon: BarChart3 },
      { label: "Programs", href: "/admin/programs", icon: Layers },
      { label: "Batches", href: "/admin/batches", icon: Building2 },
      { label: "Timetable", href: "/admin/timetable", icon: CalendarDays },
    ] },
    { title: "Operations", items: [
      { label: "Exams", href: "/admin/exams", icon: FileText },
      { label: "Results & Promotion", href: "/admin/results", icon: Award },
      { label: "Fees & Refunds", href: "/admin/fees", icon: Wallet },
      { label: "Mentors", href: "/admin/mentors", icon: GraduationCap },
      { label: "Users & Roles", href: "/admin/users", icon: UserCog },
      { label: "Announcements", href: "/admin/announcements", icon: Megaphone },
    ] },
    { title: "Governance", items: [
      { label: "Reports", href: "/admin/reports", icon: BarChart3 },
      { label: "Compliance (UGC)", href: "/admin/compliance", icon: ShieldCheck },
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
    ] },
  ],
  evaluator: [
    { items: [
      { label: "Dashboard", href: "/evaluator", icon: LayoutDashboard },
      { label: "Assigned Scripts", href: "/evaluator/scripts", icon: FileText },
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
  { label: "Site Map", href: "/sitemap", icon: Map },
];
