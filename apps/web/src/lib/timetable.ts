/** Pure timetable helpers (unit-tested in timetable.test.ts). All wall-clock times are IST (UTC+05:30, no DST). */

const IST_OFFSET = "+05:30";
const p2 = (n: number) => String(n).padStart(2, "0");

/**
 * "2026-10-05T18:00" (IST wall clock, as typed in a datetime-local field) → ISO instant.
 * A date-only value ("2026-10-05") means the start of that IST day. Strings with a zone pass through.
 */
export function istLocalToIso(local: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(local)) local = `${local}T00:00`;
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(local);
  const withSeconds = /T\d{2}:\d{2}$/.test(local) ? `${local}:00` : local;
  return new Date(hasZone ? local : `${withSeconds}${IST_OFFSET}`).toISOString();
}

/** ISO instant → "YYYY-MM-DDTHH:mm" in IST, for datetime-local inputs. */
export function isoToIstLocal(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 330 * 60_000);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}

/** Same IST time of day, on another IST date ("YYYY-MM-DD"). */
export function moveToIstDate(iso: string, date: string): string {
  return istLocalToIso(`${date}T${isoToIstLocal(iso).slice(11)}`);
}

export type GridSlot = { day: number; start: string; end: string; subject_id: string; faculty_id?: string | null };
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Overlapping slots within one batch's weekly grid (a learner cannot attend two at once). */
export function gridOverlaps(slots: GridSlot[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < slots.length; i++)
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i], b = slots[j];
      if (a.day === b.day && mins(a.start) < mins(b.end) && mins(b.start) < mins(a.end)) out.push(`${DAYS[a.day]} ${a.start}–${a.end} overlaps ${b.start}–${b.end}`);
    }
  return out;
}

/** The same faculty member in two overlapping slots, across grids that run at the same time. */
export function facultyGridClashes(mine: GridSlot[], others: { label: string; slots: GridSlot[] }[]): string[] {
  const out: string[] = [];
  for (const a of mine) {
    if (!a.faculty_id) continue;
    for (const o of others)
      for (const b of o.slots)
        if (b.faculty_id === a.faculty_id && a.day === b.day && mins(a.start) < mins(b.end) && mins(b.start) < mins(a.end))
          out.push(`${DAYS[a.day]} ${a.start}–${a.end}: faculty already teaches ${o.label} ${b.start}–${b.end}`);
  }
  return out;
}
