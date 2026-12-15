"use client";
import * as React from "react";
import Link from "next/link";
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isToday, parseISO, startOfMonth, startOfWeek, isWithinInterval } from "date-fns";
import { ChevronLeft, ChevronRight, CalendarDays, List } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type CalEvent = { id: string; title: string; date: string; end_date?: string | null; type: "holiday" | "exam" | "deadline" | "event" | "semester" | "class" | "assignment" | string; href?: string; time?: string };

const TYPE_STYLE: Record<string, { dot: string; chip: string; label: string }> = {
  class: { dot: "bg-primary", chip: "bg-primary/10 text-primary", label: "Live class" },
  assignment: { dot: "bg-gold", chip: "bg-gold/20 text-ink", label: "Assignment due" },
  exam: { dot: "bg-destructive", chip: "bg-destructive/10 text-destructive", label: "Exam" },
  holiday: { dot: "bg-green", chip: "bg-green/10 text-green", label: "Holiday" },
  deadline: { dot: "bg-gold", chip: "bg-gold/20 text-ink", label: "Deadline" },
  semester: { dot: "bg-maroon-light", chip: "bg-sand text-maroon-dark", label: "Semester" },
  event: { dot: "bg-muted-foreground", chip: "bg-muted text-muted-foreground", label: "Event" },
};
const styleFor = (t: string) => TYPE_STYLE[t] ?? TYPE_STYLE.event;

function eventsOn(day: Date, events: CalEvent[]) {
  return events.filter((e) => {
    const s = parseISO(e.date);
    const en = e.end_date ? parseISO(e.end_date) : s;
    return isSameDay(day, s) || (e.end_date ? isWithinInterval(day, { start: s, end: en }) : false);
  });
}

/** Month grid (desktop) + agenda list (mobile) built with date-fns, colour-coded by event type. */
export function CalendarGrid({ events, initialMonth }: { events: CalEvent[]; initialMonth?: string }) {
  const [month, setMonth] = React.useState(() => startOfMonth(initialMonth ? parseISO(initialMonth) : new Date()));
  const [view, setView] = React.useState<"grid" | "list">("grid");
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const monthEvents = events.filter((e) => isSameMonth(parseISO(e.date), month) || (e.end_date && isSameMonth(parseISO(e.end_date), month))).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Previous month"><ChevronLeft /></Button>
          <h2 className="min-w-[160px] text-center font-display text-lg font-semibold">{format(month, "MMMM yyyy")}</h2>
          <Button variant="outline" size="icon-sm" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Next month"><ChevronRight /></Button>
          <Button variant="ghost" size="sm" onClick={() => setMonth(startOfMonth(new Date()))}>Today</Button>
        </div>
        <div className="flex items-center gap-1">
          <Button variant={view === "grid" ? "default" : "outline"} size="sm" className="hidden md:inline-flex" onClick={() => setView("grid")} aria-label="Month grid"><CalendarDays /></Button>
          <Button variant={view === "list" ? "default" : "outline"} size="sm" onClick={() => setView("list")} aria-label="List view"><List /></Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-[11px]">
        {Object.entries(TYPE_STYLE).map(([k, v]) => (
          <span key={k} className="inline-flex items-center gap-1 text-muted-foreground"><span className={cn("h-2 w-2 rounded-full", v.dot)} /> {v.label}</span>
        ))}
      </div>

      {/* Grid: md+ only */}
      <div className={cn("hidden overflow-hidden rounded-2xl border bg-card", view === "grid" && "md:block")}>
        <div className="grid grid-cols-7 border-b bg-muted/60 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const evs = eventsOn(d, events);
            return (
              <div key={d.toISOString()} className={cn("min-h-[92px] border-b border-r p-1.5 text-xs", !isSameMonth(d, month) && "bg-muted/30 text-muted-foreground")}>
                <div className={cn("mb-1 flex h-6 w-6 items-center justify-center rounded-full font-semibold", isToday(d) && "bg-primary text-white")}>{format(d, "d")}</div>
                <div className="space-y-0.5">
                  {evs.slice(0, 3).map((e) => {
                    const s = styleFor(e.type);
                    const chip = <span className={cn("block truncate rounded px-1 py-0.5 text-[10px] font-medium", s.chip)} title={e.title}>{e.time ? `${e.time} ` : ""}{e.title}</span>;
                    return e.href ? <Link key={e.id} href={e.href}>{chip}</Link> : <div key={e.id}>{chip}</div>;
                  })}
                  {evs.length > 3 ? <span className="text-[10px] text-muted-foreground">+{evs.length - 3} more</span> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Agenda list: always on mobile, optional on desktop */}
      <div className={cn("space-y-2", view === "grid" && "md:hidden")}>
        {monthEvents.length === 0 ? <p className="rounded-2xl border border-dashed bg-card/60 py-8 text-center text-sm text-muted-foreground">Nothing scheduled this month.</p> : null}
        {monthEvents.map((e) => {
          const s = styleFor(e.type);
          const body = (
            <div className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2">
              <div className="w-12 text-center">
                <div className="text-lg font-bold leading-none">{format(parseISO(e.date), "d")}</div>
                <div className="text-[10px] uppercase text-muted-foreground">{format(parseISO(e.date), "EEE")}</div>
              </div>
              <span className={cn("h-8 w-1 rounded-full", s.dot)} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{e.title}</div>
                <div className="text-[11px] text-muted-foreground">{s.label}{e.time ? ` · ${e.time}` : ""}{e.end_date && e.end_date !== e.date ? ` · until ${format(parseISO(e.end_date), "d MMM")}` : ""}</div>
              </div>
            </div>
          );
          return e.href ? <Link key={e.id} href={e.href} className="block">{body}</Link> : <div key={e.id}>{body}</div>;
        })}
      </div>
    </div>
  );
}
