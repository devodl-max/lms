import { describe, it, expect } from "vitest";
import { cgpaToPercent, docTypesFor, isKnownDocType, testsFor, scorecardType, formatAbcId } from "./apply-catalog";
import { checkEligibility } from "./eligibility";

describe("application catalogue (programme-aware form)", () => {
  it("offers management tests for MBA, MCA tests for MCA, CUET-PG / NET for MA, CUET-UG for UG", () => {
    const codes = (c: string, l: string) => testsFor(c, l).map((t) => t.code);
    expect(codes("MBA", "PG")).toEqual(expect.arrayContaining(["CAT", "XAT", "MAT", "CMAT", "GMAT", "OTHER"]));
    expect(codes("MCA", "PG")).toContain("NIMCET");
    expect(codes("MA-ENG", "PG")).toEqual(expect.arrayContaining(["CUET-PG", "UGC-NET"]));
    expect(codes("BBA", "UG")).toContain("CUET-UG");
    expect(codes("BBA", "UG")).not.toContain("CAT");
  });
  it("requires documents from what was declared", () => {
    const req = (ctx: Parameters<typeof docTypesFor>[0]) => docTypesFor(ctx).filter((d) => d.required).map((d) => d.type);
    expect(req({ programLevel: "UG", category: "GEN" })).toEqual(["photo", "signature", "marksheet_10", "marksheet_12"]);
    const pg = req({ programLevel: "PG", category: "OBC", pwd: true, academics: [{ level: "graduation", status: "passed" }], tests: [{ test: "CAT" }] });
    expect(pg).toEqual(expect.arrayContaining(["marksheet_grad", "degree_cert", "category_cert", "pwd_cert", "scorecard_cat"]));
    // Final-year graduates do not have a degree certificate yet.
    expect(req({ programLevel: "PG", academics: [{ level: "graduation", status: "appearing" }] })).not.toContain("degree_cert");
    expect(isKnownDocType(scorecardType("CUET-PG"))).toBe(true);
    expect(isKnownDocType("../../etc")).toBe(false);
  });
  it("converts CGPA and formats the ABC / APAAR ID", () => {
    expect(cgpaToPercent(8, 10)).toBe(76);
    expect(cgpaToPercent(3.2, 4)).toBe(80);
    expect(formatAbcId("123456789012")).toBe("1234 5678 9012");
  });
  it("treats a result-awaited graduation as provisional and checks required subjects", () => {
    const rows = [
      { level: "10th" as const, board: "CBSE", year: "2015", percentage: "80" },
      { level: "12th" as const, board: "CBSE", year: "2017", percentage: "75" },
      { level: "graduation" as const, board: "Utkal", year: "2026", percentage: "", status: "appearing" as const },
    ];
    expect(checkEligibility({ required_level: "graduation", min_graduation_percent: 50 }, rows, "PG").warnings.join()).toMatch(/result awaited/);
    expect(checkEligibility({ required_level: "graduation", required_subjects: ["Mathematics"] }, rows, "PG", { subjectsConfirmed: false }).warnings.join()).toMatch(/Mathematics/);
  });
});
