import { describe, it, expect } from "vitest";
import { badges, cheer, flags, istDay, levelFor, pattern, streaks, xpFor, LEVELS, type Facts } from "./rules";

const NOW = new Date("2026-12-22T06:30:00Z"); // 12:00 IST, Tuesday
const at = (daysAgo: number, istHour = 10) => new Date(Date.parse(`${istDay(new Date(NOW.getTime() - daysAgo * 86_400_000))}T${String(istHour).padStart(2, "0")}:00:00+05:30`)).toISOString();
const base = (o: Partial<Facts> = {}): Facts => ({
  now: NOW, activity: [], lastLoginAt: null, subjects: [], quizzes: { attempts: 0, passed: 0, avg: null }, classes: { attended: 0, total: 0 },
  forum: { threads: 0, posts: 0 }, groups: 0, doubts: 0, tickets: { open: 0, total: 0 }, results: { published: 0, failed: 0, sgpa: null }, mentor: { id: "m1", name: "Suresh" }, ...o,
});

describe("streaks", () => {
  it("is zero with no activity", () => expect(streaks([], NOW)).toEqual({ current: 0, best: 0 }));
  it("counts consecutive IST days ending today", () => expect(streaks([at(0), at(1), at(2)], NOW)).toEqual({ current: 3, best: 3 }));
  it("still counts when the last activity was yesterday", () => expect(streaks([at(1), at(2)], NOW).current).toBe(2));
  it("breaks after a missed day but remembers the best run", () => expect(streaks([at(0), at(3), at(4), at(5), at(6)], NOW)).toEqual({ current: 1, best: 4 }));
  it("resets when the last activity is two days old", () => expect(streaks([at(2), at(3)], NOW).current).toBe(0));
  it("counts several actions on one day once", () => expect(streaks([at(0, 9), at(0, 11), at(0, 20)], NOW)).toEqual({ current: 1, best: 1 }));
  it("uses India time: 23:30 IST and 00:30 IST next day are two days", () => {
    const late = new Date(Date.parse(`${istDay(at(1))}T23:30:00+05:30`)).toISOString();
    const early = new Date(Date.parse(`${istDay(at(0))}T00:30:00+05:30`)).toISOString();
    expect(streaks([late, early], NOW)).toEqual({ current: 2, best: 2 });
  });
});

describe("levels and XP", () => {
  it("starts at level 1", () => expect(levelFor(0)).toMatchObject({ level: 1, title: "Newcomer", from: 0, next: LEVELS[1] }));
  it("moves up exactly at a threshold", () => { expect(levelFor(99).level).toBe(1); expect(levelFor(100).level).toBe(2); });
  it("caps at the top level with a next target above it", () => { const l = levelFor(99_999); expect(l.level).toBe(LEVELS.length); expect(l.next).toBeGreaterThan(l.from); });
  it("rewards doing things, not only logging in", () => {
    const idle = xpFor(base({ activity: [at(0)] }));
    const busy = xpFor(base({ activity: [at(0)], quizzes: { attempts: 2, passed: 1, avg: 70 }, forum: { threads: 1, posts: 2 } }));
    expect(busy).toBeGreaterThan(idle);
    expect(idle).toBe(3);
  });
});

describe("pattern", () => {
  it("finds the peak weekday and part of day in IST", () => {
    const p = pattern(base({ activity: [at(0, 19), at(7, 20), at(14, 18), at(1, 9)] })); // three Tuesday evenings
    expect(p.peakDay).toBe("Tuesday");
    expect(p.peakPart).toBe("Evening");
    expect(p.grid[1][3]).toBe(3);
  });
  it("is empty and quiet with no activity", () => expect(pattern(base())).toMatchObject({ peakDay: null, peakPart: null, activeDays28: 0, consistency: "quiet", style: null }));
  it("only counts the last 28 days for consistency", () => {
    const acts = Array.from({ length: 40 }, (_, i) => at(i));
    expect(pattern(base({ activity: acts })).activeDays28).toBe(28); // today plus the 27 days before it
    expect(pattern(base({ activity: acts })).consistency).toBe("steady");
  });
  it("names the main way of learning", () => expect(pattern(base({ activity: [at(0)], quizzes: { attempts: 9, passed: 5, avg: 60 } })).style).toBe("practising with quizzes"));
});

describe("flags and who to talk to", () => {
  it("asks a learner who never started to begin, pointing to the mentor", () => {
    const f = flags(base());
    expect(f[0]).toMatchObject({ key: "away", tone: "alert", talkTo: { role: "mentor", name: "Suresh" } });
  });
  it("nudges after 7 days away and alerts after 14", () => {
    expect(flags(base({ activity: [at(8)] })).find((x) => x.key === "away")?.tone).toBe("nudge");
    expect(flags(base({ activity: [at(15)] })).find((x) => x.key === "away")?.tone).toBe("alert");
    expect(flags(base({ activity: [at(6)] })).find((x) => x.key === "away")).toBeUndefined();
  });
  it("sends subject trouble to that subject's teacher", () => {
    const f = flags(base({ activity: [at(0)], subjects: [{ id: "s1", code: "PGDBA101", name: "Mgmt", pct: 40, quizAvg: 35, quizzes: 2, faculty: [{ id: "t1", name: "Anjali" }] }] }));
    expect(f.find((x) => x.key === "subject:s1")).toMatchObject({ tone: "alert", talkTo: { role: "faculty", name: "Anjali", subject: "PGDBA101" } });
  });
  it("flags a subject that lags far behind the others", () => {
    const subj = (id: string, pct: number) => ({ id, code: id, name: id, pct, quizAvg: null, quizzes: 0, faculty: [] });
    const f = flags(base({ activity: [at(0)], subjects: [subj("A", 90), subj("B", 80), subj("C", 10)] }));
    expect(f.map((x) => x.key)).toContain("subject:C");
    expect(f.find((x) => x.key === "subject:C")?.talkTo?.role).toBe("mentor"); // no teacher assigned → mentor
  });
  it("falls back to the helpdesk when there is no mentor", () => expect(flags(base({ mentor: null }))[0].talkTo).toEqual({ role: "helpdesk", name: "Helpdesk" }));
  it("flags low class attendance only after three classes", () => {
    expect(flags(base({ activity: [at(0)], classes: { attended: 0, total: 2 } })).some((x) => x.key === "classes")).toBe(false);
    expect(flags(base({ activity: [at(0)], classes: { attended: 1, total: 4 } })).some((x) => x.key === "classes")).toBe(true);
  });
  it("puts alerts before nudges before friendly tips", () => {
    const f = flags(base({ activity: [at(8)], results: { published: 3, failed: 1, sgpa: 6 }, tickets: { open: 1, total: 1 } }));
    const order = f.map((x) => x.tone);
    expect(order).toEqual([...order].sort((a, b) => ["alert", "nudge", "warm"].indexOf(a) - ["alert", "nudge", "warm"].indexOf(b)));
  });
  it("shows nothing for a healthy, active learner", () => {
    const f = flags(base({ activity: [at(0)], forum: { threads: 1, posts: 3 }, classes: { attended: 4, total: 4 }, subjects: [{ id: "s", code: "S", name: "S", pct: 70, quizAvg: 80, quizzes: 3, faculty: [] }] }));
    expect(f).toEqual([]);
  });
});

describe("badges and cheer", () => {
  it("awards badges from real activity and keeps the rest locked with a hint", () => {
    const b = badges(base({ activity: [at(0)], quizzes: { attempts: 3, passed: 3, avg: 85 }, groups: 1 }), { best: 7 });
    const earned = b.filter((x) => x.earned).map((x) => x.key);
    expect(earned).toEqual(expect.arrayContaining(["first_steps", "quiz_taker", "sharp_shooter", "on_fire", "team_player"]));
    expect(b.filter((x) => !x.earned).every((x) => x.hint.length > 5)).toBe(true);
  });
  it("cheers a long streak first", () => expect(cheer(base(), { current: 9 }, levelFor(10))).toMatch(/9-day streak/));
  it("encourages a learner who has not started", () => expect(cheer(base(), { current: 0 }, levelFor(0))).toMatch(/lesson one/));
});
