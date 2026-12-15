import { describe, it, expect } from "vitest";
import { semesterWeek, nextClass, sortDue, overdueCount, type DueItem } from "./dashboard";

describe("semesterWeek", () => {
  it("reports week n of N while the semester runs", () => {
    const w = semesterWeek("2026-07-15", "2027-01-10", new Date("2026-10-04T10:00:00"))!;
    expect(w.phase).toBe("running");
    expect(w.week).toBe(12);
    expect(w.weeks).toBe(26);
    expect(w.pct).toBeGreaterThan(40);
    expect(w.pct).toBeLessThan(50);
  });
  it("clamps before the start and after the end", () => {
    expect(semesterWeek("2026-07-15", "2027-01-10", new Date("2026-07-01"))!.phase).toBe("before");
    const after = semesterWeek("2026-07-15", "2027-01-10", new Date("2027-02-01"))!;
    expect(after).toMatchObject({ phase: "ended", pct: 100, daysLeft: 0 });
  });
  it("returns null for missing or inverted dates", () => {
    expect(semesterWeek(null, "2027-01-10")).toBeNull();
    expect(semesterWeek("2027-01-10", "2026-07-15")).toBeNull();
  });
});

describe("nextClass", () => {
  const now = new Date("2026-10-04T18:30:00Z");
  it("prefers a class in progress, skips finished and cancelled ones", () => {
    const s = [
      { id: "done", starts_at: "2026-10-04T10:00:00Z", ends_at: "2026-10-04T11:00:00Z" },
      { id: "cancelled", starts_at: "2026-10-04T18:00:00Z", ends_at: "2026-10-04T19:00:00Z", status: "cancelled" },
      { id: "live", starts_at: "2026-10-04T18:15:00Z", ends_at: "2026-10-04T19:15:00Z" },
      { id: "later", starts_at: "2026-10-05T18:00:00Z", ends_at: "2026-10-05T19:00:00Z" },
    ];
    expect(nextClass(s, now)?.id).toBe("live");
    expect(nextClass([], now)).toBeNull();
  });
});

describe("sortDue", () => {
  const now = new Date("2026-10-04T00:00:00Z");
  const items: DueItem[] = [
    { id: "q", kind: "quiz", title: "Quiz", href: "", due_at: null },
    { id: "soon", kind: "assignment", title: "Soon", href: "", due_at: "2026-10-06T00:00:00Z" },
    { id: "late2", kind: "assignment", title: "Late 2", href: "", due_at: "2026-09-20T00:00:00Z" },
    { id: "late1", kind: "assignment", title: "Late 1", href: "", due_at: "2026-09-10T00:00:00Z" },
  ];
  it("orders overdue (oldest first), then upcoming, then undated", () => {
    expect(sortDue(items, now).map((i) => i.id)).toEqual(["late1", "late2", "soon", "q"]);
    expect(overdueCount(items, now)).toBe(2);
  });
});
