import { describe, it, expect } from "vitest";
import { checkEligibility, eligibilitySummary, normalizeCriteria, type AcademicRow } from "./eligibility";

const rows = (grad: string, twelfth = "60"): AcademicRow[] => [
  { level: "10th", board: "CBSE", year: "2010", percentage: "70" },
  { level: "12th", board: "CBSE", year: "2012", percentage: twelfth },
  { level: "graduation", board: "Utkal", year: "2016", percentage: grad },
];

describe("eligibility (Stage 1 fix: thresholds were ignored)", () => {
  it("applies min_graduation_percent (seeded MBA/MCA shape)", () => {
    const c = { required_level: "graduation", min_graduation_percent: 50 };
    expect(checkEligibility(c, rows("42"), "PG").ok).toBe(false);
    expect(checkEligibility(c, rows("42"), "PG").warnings[0]).toMatch(/below the minimum 50%/);
    expect(checkEligibility(c, rows("55"), "PG").ok).toBe(true);
  });
  it("applies min_percent from the admin programme builder to the qualifying level", () => {
    expect(checkEligibility({ required_level: "10+2", min_percent: 45 }, rows("80", "40"), "UG").ok).toBe(false);
    expect(checkEligibility({ required_level: "graduation", min_percent: 50 }, rows("49"), "PG").ok).toBe(false);
  });
  it("still accepts the legacy min_qualification / min_percentage keys", () => {
    expect(checkEligibility({ min_qualification: "graduation", min_percentage: 50 }, rows("45"), "PG").ok).toBe(false);
  });
  it("flags missing levels and impossible values", () => {
    const r = checkEligibility({ required_level: "graduation" }, rows("120").slice(0, 2), "PG");
    expect(r.warnings.some((w) => /Graduation details are missing/.test(w))).toBe(true);
    expect(checkEligibility({}, rows("120"), "PG").warnings.some((w) => /looks wrong/.test(w))).toBe(true);
  });
  it("normalises and summarises", () => {
    expect(normalizeCriteria({ required_level: "10+2", min_percent: 45 }).qual).toBe("12th");
    expect(eligibilitySummary({ required_level: "graduation", min_graduation_percent: 50, note: "Any discipline" }, "PG")).toMatch(/Bachelor's degree .* at least 50% marks\. Any discipline\./);
  });
});
