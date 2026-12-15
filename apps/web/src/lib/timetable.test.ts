import { describe, it, expect } from "vitest";
import { istLocalToIso, isoToIstLocal, moveToIstDate, gridOverlaps, facultyGridClashes } from "./timetable";

describe("IST conversions", () => {
  it("treats datetime-local values as IST regardless of the machine timezone", () => {
    expect(istLocalToIso("2026-10-05T18:00")).toBe("2026-10-05T12:30:00.000Z");
    expect(istLocalToIso("2026-10-06T00:30")).toBe("2026-10-05T19:00:00.000Z");
    expect(istLocalToIso("2026-10-05T12:30:00Z")).toBe("2026-10-05T12:30:00.000Z");
    expect(isoToIstLocal("2026-10-05T19:00:00Z")).toBe("2026-10-06T00:30");
    expect(istLocalToIso("2026-10-31")).toBe("2026-10-30T18:30:00.000Z"); // date-only = start of the IST day
  });
  it("moves a class to another IST date keeping its IST start time", () => {
    // 00:30 IST on 6 Oct is 19:00 UTC on 5 Oct; moving to 9 Oct must give 00:30 IST on 9 Oct.
    expect(moveToIstDate("2026-10-05T19:00:00Z", "2026-10-09")).toBe("2026-10-08T19:00:00.000Z");
  });
});

describe("grid checks", () => {
  const s = (day: number, start: string, end: string, faculty_id: string | null = null) => ({ day, start, end, subject_id: "x", faculty_id });
  it("finds overlapping slots on the same day only", () => {
    expect(gridOverlaps([s(1, "18:00", "19:00"), s(1, "18:30", "19:30"), s(2, "18:00", "19:00")])).toHaveLength(1);
    expect(gridOverlaps([s(1, "18:00", "19:00"), s(1, "19:00", "20:00")])).toHaveLength(0); // back-to-back is fine
  });
  it("finds a faculty member double-booked in another batch", () => {
    const clash = facultyGridClashes([s(3, "18:00", "19:00", "f1")], [{ label: "BBA Jul-2026", slots: [s(3, "18:30", "19:30", "f1"), s(3, "18:00", "19:00", "f2")] }]);
    expect(clash).toEqual(["Wed 18:00–19:00: faculty already teaches BBA Jul-2026 18:30–19:30"]);
  });
});
