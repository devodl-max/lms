// Question-bank generator: 15 questions per subject across mcq / true_false / match / short / long.
// Marks are chosen so that one paper with all 15 questions totals 70 (6×2 + 3×2 + 2×5 + 2×6 + 2×15).
import { pick } from '../lib/rand.mjs';

const DIFF = ['easy', 'medium', 'hard'];

export function generateQuestions(subject, chapters) {
  const terms = subject.terms ?? ['key concept', 'framework', 'process', 'principle', 'model', 'method'];
  const topics = chapters.map((c) => c.title);
  const out = [];
  const ch = (i) => chapters[i % chapters.length].id;
  // 6 MCQ (2 marks)
  for (let i = 0; i < 6; i++) {
    const topic = topics[i % topics.length];
    const term = terms[i % terms.length];
    const correct = ['a', 'b', 'c', 'd'][i % 4];
    const options = ['a', 'b', 'c', 'd'].map((id, k) => ({
      id,
      text: id === correct ? `It is the ${term} applied to ${topic.toLowerCase()}` : `It is a ${['financial', 'legal', 'technical', 'historical'][k]} footnote unrelated to ${topic.toLowerCase()}`,
    }));
    out.push({ chapter_id: ch(i), type: 'mcq', difficulty: DIFF[i % 3], marks: 2, tags: ['mcq', slug(topic), subject.code],
      body: { text: `Which statement best describes the role of "${term}" in ${topic}?`, options }, answer: { correct: [correct] } });
  }
  // 3 True/False (2 marks)
  for (let i = 0; i < 3; i++) {
    const topic = topics[(i + 2) % topics.length];
    const truth = i !== 1;
    out.push({ chapter_id: ch(i + 6), type: 'true_false', difficulty: DIFF[i % 3], marks: 2, tags: ['true_false', slug(topic), subject.code],
      body: { text: truth ? `${topic} is covered in ${subject.name} as part of ${chapters[(i + 2) % chapters.length].moduleTitle}.` : `${topic} has no practical application in ${subject.name}.`, options: [{ id: 'true', text: 'True' }, { id: 'false', text: 'False' }] },
      answer: { correct: [truth] } });
  }
  // 2 Match (5 marks)
  for (let i = 0; i < 2; i++) {
    const pairs = terms.slice(i * 3, i * 3 + 3).map((t, k) => ({ left: t, right: `Definition ${k + 1}: ${t} explained in context of ${topics[(k + i) % topics.length]}` }));
    const map = Object.fromEntries(pairs.map((p) => [p.left, p.right]));
    out.push({ chapter_id: ch(i + 9), type: 'match', difficulty: 'medium', marks: 5, tags: ['match', subject.code],
      body: { text: `Match each term with its definition (${subject.name}).`, pairs }, answer: { pairs: map } });
  }
  // 2 Short (6 marks)
  for (let i = 0; i < 2; i++) {
    const term = terms[(i + 4) % terms.length];
    out.push({ chapter_id: ch(i + 11), type: 'short', difficulty: 'medium', marks: 6, tags: ['short', subject.code],
      body: { text: `In one or two sentences, define "${term}" and give one example from ${topics[(i + 3) % topics.length]}.` }, answer: { correct: [term, term.toLowerCase()] } });
  }
  // 2 Long (15 marks)
  for (let i = 0; i < 2; i++) {
    const topic = topics[(i * 4 + 1) % topics.length];
    out.push({ chapter_id: ch(i + 13), type: 'long', difficulty: 'hard', marks: 15, tags: ['long', slug(topic), subject.code],
      body: { text: `Discuss ${topic} with reference to an Indian organisation of your choice. Explain the concept, apply the framework from the lectures, and critically evaluate its limitations. (approx. 500 words)` }, answer: { rubric: [{ criterion: 'Concept explained', max: 5 }, { criterion: 'Application', max: 5 }, { criterion: 'Critical evaluation', max: 5 }] } });
  }
  return out;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

/** Produce a student's answer for a question with probability p of being correct. Returns [answerJson, isCorrect]. */
export function answerFor(q, p, rnd) {
  const correct = rnd() < p;
  if (q.type === 'mcq') {
    const right = q.answer.correct[0];
    return [correct ? right : pick(['a', 'b', 'c', 'd'].filter((x) => x !== right)), correct];
  }
  if (q.type === 'true_false') {
    const right = q.answer.correct[0];
    return [correct ? right : !right, correct];
  }
  if (q.type === 'match') {
    if (correct) return [q.answer.pairs, true];
    const keys = Object.keys(q.answer.pairs); const vals = Object.values(q.answer.pairs);
    return [Object.fromEntries(keys.map((k, i) => [k, vals[(i + 1) % vals.length]])), false];
  }
  if (q.type === 'short') return [correct ? q.answer.correct[0] : 'Not sure about this one.', correct];
  // long: free text, graded by evaluator
  return [`Answer to "${q.body.text.slice(0, 40)}..." — ${correct ? 'A well-structured essay covering concept, application and limitations with an Indian example.' : 'A brief, partly relevant answer.'}`, correct];
}
