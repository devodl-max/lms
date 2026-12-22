import { describe, it, expect } from "vitest";
import { completeShare, countModule, missing, score } from "./rules";

const item = (type: string, published = true, deleted = false) => ({ type, published_at: published ? "2026-07-01T00:00:00Z" : null, deleted_at: deleted ? "2026-08-01T00:00:00Z" : null });

describe("four-quadrant coverage", () => {
  it("counts each quadrant separately", () => {
    const c = countModule([item("pdf"), item("reading"), item("video")], 2, [{ published: true }]);
    expect(c).toEqual({ elm: 2, video: 1, discussion: 2, assessment: 1 });
    expect(missing(c)).toEqual([]);
    expect(score(c)).toBe(4);
  });
  it("does not count drafts, deleted items or unpublished quizzes", () => {
    const c = countModule([item("pdf", false), item("video", true, true)], 0, [{ published: false }]);
    expect(c).toEqual({ elm: 0, video: 0, discussion: 0, assessment: 0 });
    expect(missing(c)).toEqual(["elm", "video", "discussion", "assessment"]);
    expect(score(c)).toBe(0);
  });
  it("treats a video quiz checkpoint as self-assessment when published", () => expect(countModule([], 0, [{ published: true, is_embedded_in_video: true }]).assessment).toBe(1));
  it("reports exactly the missing quadrant", () => expect(missing(countModule([item("pdf"), item("video")], 1, []))).toEqual(["assessment"]));
  it("never counts negative discussions", () => expect(countModule([], -3, []).discussion).toBe(0));
  it("does not count unknown content types as e-material", () => expect(countModule([item("scorm")], 0, []).elm).toBe(0));
  it("computes the share of complete modules", () => {
    const full = { elm: 1, video: 1, discussion: 1, assessment: 1 }, gap = { elm: 1, video: 1, discussion: 0, assessment: 1 };
    expect(completeShare([])).toBe(0);
    expect(completeShare([full, full, gap])).toBe(67);
    expect(completeShare([full])).toBe(100);
  });
});
