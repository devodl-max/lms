import { describe, it, expect } from "vitest";
import { validContentName, inr, statusColor, initials, slugify, titleCase, ROLE_HOME } from "./utils";

describe("content naming convention Unit-Topic-Sequence", () => {
  it("accepts U1-Introduction to Management-01", () => {
    expect(validContentName("U1-Introduction to Management-01")).toBe(true);
    expect(validContentName("U12-Cost Accounting Basics-07")).toBe(true);
  });
  it("rejects names without unit, topic or sequence", () => {
    expect(validContentName("Introduction-01")).toBe(false);
    expect(validContentName("U1-Intro")).toBe(false);
    expect(validContentName("U1--01")).toBe(false);
    expect(validContentName("Unit1-Intro-1")).toBe(false);
  });
});

describe("formatters", () => {
  it("formats INR without decimals", () => {
    expect(inr(160000)).toContain("1,60,000");
    expect(inr(null)).toContain("0");
  });
  it("derives initials and slugs", () => {
    expect(initials("Ananya Sharma")).toBe("AS");
    expect(initials(null)).toBe("?");
    expect(slugify("Privacy Policy v1.0")).toBe("privacy-policy-v1-0");
    expect(titleCase("fee_paid")).toBe("Fee Paid");
  });
});

describe("status colours", () => {
  it("maps lifecycle statuses to tones", () => {
    expect(statusColor("ACTIVE")).toContain("green");
    expect(statusColor("BACKLOG")).toContain("destructive");
    expect(statusColor("PENDING")).toContain("gold");
    expect(statusColor("weird")).toContain("muted");
  });
});

describe("role routing", () => {
  it("has a home for every role", () => {
    for (const r of ["super_admin", "admin", "faculty", "mentor", "evaluator", "proctor", "student", "applicant"]) expect(ROLE_HOME[r]).toBeTruthy();
  });
});

describe("IST formatting (server may run in UTC)", () => {
  it("formats instants in India time", async () => {
    const { fmtTime, fmtDate, istDayKey, startOfIstDay } = await import("./utils");
    expect(fmtTime("2026-10-05T12:30:00Z")).toBe("6:00 PM");
    expect(fmtDate("2026-10-05T19:00:00Z")).toBe("6 Oct 2026"); // 00:30 IST next day
    expect(istDayKey("2026-10-05T19:00:00Z")).toBe("2026-10-06");
    expect(startOfIstDay(new Date("2026-10-05T19:00:00Z")).toISOString()).toBe("2026-10-05T18:30:00.000Z");
  });
});
