/**
 * Learner insights: pure scoring rules (no database), shared by the student, faculty, mentor and admin views.
 * Everything here is deterministic so it can be unit-tested; the loader in ./learner.ts feeds it.
 */

export type Facts = {
  now: Date;
  /** ISO timestamps of anything the learner did (logins, views, quiz submits, posts…). */
  activity: string[];
  lastLoginAt: string | null;
  subjects: { id: string; code: string; name: string; pct: number; quizAvg: number | null; quizzes: number; faculty: { id: string; name: string }[] }[];
  quizzes: { attempts: number; passed: number; avg: number | null };
  classes: { attended: number; total: number };
  forum: { threads: number; posts: number };
  groups: number;
  doubts: number;
  tickets: { open: number; total: number };
  results: { published: number; failed: number; sgpa: number | null };
  mentor: { id: string; name: string } | null;
};

export type Level = { level: number; title: string; xp: number; from: number; next: number };
export type Badge = { key: string; label: string; earned: boolean; hint: string };
export type Pattern = { peakPart: string | null; peakDay: string | null; activeDays28: number; consistency: "steady" | "on and off" | "quiet"; style: string | null; grid: number[][] };
export type Flag = { key: string; tone: "warm" | "nudge" | "alert"; title: string; text: string; talkTo: { role: "mentor" | "faculty" | "helpdesk"; name: string; id?: string; subject?: string } | null };

const DAY = 86_400_000;
export const LEVELS = [0, 100, 250, 500, 900, 1400, 2000, 2800, 3800, 5000];
const TITLES = ["Newcomer", "Explorer", "Learner", "Go-getter", "Achiever", "Scholar", "Star scholar", "Expert", "Master", "Legend"];
const PARTS = ["Night", "Morning", "Afternoon", "Evening"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Day key in India time (the university's time zone). */
export function istDay(d: Date | string): string {
  return new Date(new Date(d).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/** Experience points: rewards doing, not just logging in. */
export function xpFor(f: Facts): number {
  const completedPct = f.subjects.reduce((a, s) => a + s.pct, 0);
  const activeDays = new Set(f.activity.map(istDay)).size;
  return Math.round(completedPct * 2 + f.quizzes.attempts * 10 + f.quizzes.passed * 20 + f.classes.attended * 15 + f.forum.threads * 15 + f.forum.posts * 5 + f.groups * 10 + f.doubts * 5 + activeDays * 3);
}

export function levelFor(xp: number): Level {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1]) i++;
  const next = LEVELS[i + 1] ?? LEVELS[i] + 1500;
  return { level: i + 1, title: TITLES[i], xp, from: LEVELS[i], next };
}

/** Current streak (consecutive active days ending today or yesterday) and the best streak. */
export function streaks(activity: string[], now: Date): { current: number; best: number } {
  const days = [...new Set(activity.map(istDay))].sort();
  if (!days.length) return { current: 0, best: 0 };
  let best = 1, run = 1;
  for (let i = 1; i < days.length; i++) {
    run = Date.parse(days[i]) - Date.parse(days[i - 1]) === DAY ? run + 1 : 1;
    best = Math.max(best, run);
  }
  const today = istDay(now), yesterday = istDay(new Date(now.getTime() - DAY));
  const last = days[days.length - 1];
  return { current: last === today || last === yesterday ? run : 0, best };
}

/** When and how the learner studies: weekday × part-of-day grid (IST), peaks and consistency. */
export function pattern(f: Facts): Pattern {
  const grid = Array.from({ length: 7 }, () => [0, 0, 0, 0]);
  const since = f.now.getTime() - 28 * DAY;
  for (const a of f.activity) {
    const t = new Date(new Date(a).getTime() + 5.5 * 3_600_000);
    const day = (t.getUTCDay() + 6) % 7, h = t.getUTCHours();
    grid[day][h < 6 ? 0 : h < 12 ? 1 : h < 17 ? 2 : 3]++;
  }
  const flat = grid.flatMap((r, d) => r.map((v, p) => ({ v, d, p })));
  const top = flat.reduce((a, b) => (b.v > a.v ? b : a), { v: 0, d: -1, p: -1 });
  const byDay = grid.map((r) => r.reduce((a, b) => a + b, 0));
  const peakDay = Math.max(...byDay) > 0 ? DAYS[byDay.indexOf(Math.max(...byDay))] : null;
  const activeDays28 = new Set(f.activity.filter((a) => Date.parse(a) >= since).map(istDay)).size;
  const doing = [
    { s: "watching and reading", v: f.subjects.reduce((a, s) => a + s.pct, 0) / 10 },
    { s: "practising with quizzes", v: f.quizzes.attempts * 2 },
    { s: "discussing with classmates", v: f.forum.threads * 2 + f.forum.posts + f.groups },
    { s: "attending live classes", v: f.classes.attended * 2 },
  ].sort((a, b) => b.v - a.v);
  return { grid, peakPart: top.v ? PARTS[top.p] : null, peakDay, activeDays28, consistency: activeDays28 >= 12 ? "steady" : activeDays28 >= 4 ? "on and off" : "quiet", style: doing[0].v > 0 ? doing[0].s : null };
}

export function badges(f: Facts, streak: { best: number }): Badge[] {
  const avg = f.subjects.length ? f.subjects.reduce((a, s) => a + s.pct, 0) / f.subjects.length : 0;
  const att = f.classes.total ? (100 * f.classes.attended) / f.classes.total : 0;
  return [
    { key: "first_steps", label: "First steps", earned: f.activity.length > 0, hint: "Open your first lesson" },
    { key: "quiz_taker", label: "Quiz taker", earned: f.quizzes.attempts >= 1, hint: "Try any quiz" },
    { key: "sharp_shooter", label: "Sharp shooter", earned: (f.quizzes.avg ?? 0) >= 80 && f.quizzes.attempts >= 3, hint: "Average 80% over 3 quizzes" },
    { key: "on_fire", label: "On fire", earned: streak.best >= 7, hint: "Study 7 days in a row" },
    { key: "half_way", label: "Half-way hero", earned: avg >= 50, hint: "Finish half of your course" },
    { key: "regular", label: "Class regular", earned: f.classes.total >= 3 && att >= 80, hint: "Attend 80% of live classes" },
    { key: "voice", label: "Voice of the class", earned: f.forum.threads + f.forum.posts >= 5, hint: "Post 5 times in forums" },
    { key: "team_player", label: "Team player", earned: f.groups >= 1, hint: "Join a study group" },
    { key: "curious", label: "Curious mind", earned: f.doubts >= 1, hint: "Ask a doubt on a video" },
  ];
}

/** Friendly flags with who to talk to. Ordered most important first. */
export function flags(f: Facts): Flag[] {
  const out: Flag[] = [];
  const mentor = f.mentor ? { role: "mentor" as const, name: f.mentor.name, id: f.mentor.id } : { role: "helpdesk" as const, name: "Helpdesk" };
  const lastSeen = Math.max(f.lastLoginAt ? Date.parse(f.lastLoginAt) : 0, ...f.activity.map((a) => Date.parse(a)));
  const away = lastSeen ? Math.floor((f.now.getTime() - lastSeen) / DAY) : null;
  if (away === null || away >= 7) out.push({ key: "away", tone: away === null || away >= 14 ? "alert" : "nudge", title: away === null ? "Let's get started!" : `We missed you for ${away} days`, text: "A short session today keeps the streak alive. Your mentor can help you plan the week.", talkTo: mentor });
  const avg = f.subjects.length ? f.subjects.reduce((a, s) => a + s.pct, 0) / f.subjects.length : 0;
  for (const s of f.subjects) {
    const behind = s.pct < 25 && avg >= 40;
    const weak = s.quizAvg !== null && s.quizzes >= 1 && s.quizAvg < 50;
    if (!behind && !weak) continue;
    const t = s.faculty[0];
    out.push({ key: `subject:${s.id}`, tone: weak ? "alert" : "nudge", title: weak ? `${s.code} quizzes feel tough` : `${s.code} is waiting for you`, text: weak ? `Your quiz average here is ${Math.round(s.quizAvg!)}%. A quick chat with the teacher clears most doubts.` : `Only ${s.pct}% done while you are ${Math.round(avg)}% overall. One lesson a day closes the gap.`, talkTo: t ? { role: "faculty", name: t.name, id: t.id, subject: s.code } : mentor });
  }
  if (f.classes.total >= 3 && f.classes.attended / f.classes.total < 0.6) out.push({ key: "classes", tone: "nudge", title: "Live classes miss you", text: `You joined ${f.classes.attended} of ${f.classes.total}. Recordings help, but live doubts are faster.`, talkTo: mentor });
  if (f.results.failed > 0) out.push({ key: "backlog", tone: "alert", title: `${f.results.failed} paper${f.results.failed > 1 ? "s" : ""} to clear`, text: "Plan the backlog exam early. Your mentor can map out a revision plan.", talkTo: mentor });
  if (f.forum.threads + f.forum.posts === 0 && f.activity.length > 0) out.push({ key: "forum", tone: "warm", title: "Say hello in the forum", text: "Asking or answering one question a week helps you remember more.", talkTo: null });
  if (f.tickets.open > 0) out.push({ key: "tickets", tone: "warm", title: `${f.tickets.open} help request${f.tickets.open > 1 ? "s" : ""} open`, text: "The helpdesk is on it. You can add details any time.", talkTo: { role: "helpdesk", name: "Helpdesk" } });
  const order = { alert: 0, nudge: 1, warm: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** One encouraging headline that fits the data. */
export function cheer(f: Facts, streak: { current: number }, lvl: Level): string {
  if (streak.current >= 7) return `${streak.current}-day streak. You are unstoppable!`;
  if (streak.current >= 3) return `${streak.current} days in a row. Keep the fire going!`;
  if (lvl.level >= 5) return `Level ${lvl.level} ${lvl.title}. Great work so far!`;
  if (f.activity.length === 0) return "Every expert started with lesson one.";
  return `${lvl.next - lvl.xp} XP to level ${lvl.level + 1}. You've got this!`;
}
