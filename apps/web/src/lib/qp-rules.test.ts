import { describe, it, expect } from "vitest";
import { paperIssues, paperMarks, sectionMarks, sectionRule, type QpPaper, type QpQuestion } from "./qp-rules";

const obj = (marks = 2, o: Partial<QpQuestion> = {}): QpQuestion => ({ type: "objective", text: "Which is right?", options: [{ id: "a", text: "Yes" }, { id: "b", text: "No" }], correct: ["a"], model_answer: "", marks, co_id: "co1", ...o });
const sub = (marks = 10, o: Partial<QpQuestion> = {}): QpQuestion => ({ type: "subjective", text: "Explain planning.", options: [], correct: [], model_answer: "Steps…", marks, co_id: "co2", ...o });
const paper = (o: Partial<QpPaper> = {}): QpPaper => ({ subject_id: "s", title: "Term end", duration_minutes: 120, instructions: "", sections: [
  { title: "A", instructions: "Attempt all", attempt_count: null, questions: [obj(), obj(), obj()] },
  { title: "B", instructions: "Any two", attempt_count: 2, questions: [sub(), sub(), sub()] },
], ...o });

describe("question paper marks", () => {
  it("adds all questions when every question must be attempted", () => expect(sectionMarks({ attempt_count: null, questions: [obj(2), obj(3)] })).toBe(5));
  it("counts only the questions to attempt in an 'any n' section", () => expect(sectionMarks({ attempt_count: 2, questions: [sub(), sub(), sub()] })).toBe(20));
  it("treats attempt_count >= questions as attempt all", () => expect(sectionMarks({ attempt_count: 5, questions: [sub(), sub()] })).toBe(20));
  it("totals the paper", () => expect(paperMarks(paper())).toBe(26));
  it("handles half marks without float noise", () => expect(sectionMarks({ attempt_count: null, questions: [obj(0.1), obj(0.2)] })).toBe(0.3));
  it("describes the attempt rule", () => {
    expect(sectionRule({ attempt_count: 2, questions: [sub(), sub(), sub()] })).toBe("Attempt any 2 of 3 questions");
    expect(sectionRule({ attempt_count: null, questions: [sub()] })).toBe("Attempt all questions");
  });
});

describe("question paper checks before sending to the evaluator", () => {
  it("accepts a complete paper", () => expect(paperIssues(paper())).toEqual([]));
  it("needs a title and at least one section", () => expect(paperIssues(paper({ title: "", sections: [] }))).toEqual(["Give the paper a title", "Add at least one section"]));
  it("needs a CO on every question", () => expect(paperIssues(paper({ sections: [{ title: "A", instructions: "", attempt_count: null, questions: [obj(2, { co_id: null })] }] }))).toContain("Question 1: choose a course outcome (CO)"));
  it("needs marks above zero", () => expect(paperIssues(paper({ sections: [{ title: "A", instructions: "", attempt_count: null, questions: [obj(0)] }] }))).toContain("Question 1: assign marks"));
  it("needs a correct option that exists", () => expect(paperIssues(paper({ sections: [{ title: "A", instructions: "", attempt_count: null, questions: [obj(2, { correct: ["z"] })] }] }))).toContain("Question 1: mark the correct option"));
  it("needs every option filled in", () => expect(paperIssues(paper({ sections: [{ title: "A", instructions: "", attempt_count: null, questions: [obj(2, { options: [{ id: "a", text: "Yes" }, { id: "b", text: " " }] })] }] }))).toContain("Question 1: fill in every option"));
  it("rejects 'attempt 4' when the section has 3 questions", () => expect(paperIssues(paper({ sections: [{ title: "B", instructions: "", attempt_count: 4, questions: [sub(), sub(), sub()] }] }))[0]).toMatch(/attempt 4, but it has 3/));
  it("requires equal marks when learners choose questions", () => expect(paperIssues(paper({ sections: [{ title: "B", instructions: "", attempt_count: 2, questions: [sub(10), sub(5), sub(10)] }] }))).toContain("B: with a choice of questions, every question must carry the same marks"));
  it("numbers questions across sections", () => {
    const issues = paperIssues(paper({ sections: [{ title: "A", instructions: "", attempt_count: null, questions: [obj()] }, { title: "B", instructions: "", attempt_count: null, questions: [sub(10, { text: "?" })] }] }));
    expect(issues).toEqual(["Question 2: write the question"]);
  });
});
