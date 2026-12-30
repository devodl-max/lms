// Step 3: load a prepared programme bundle into the LMS.
//
//   node scripts/content-import/import.mjs <out dir from prepare.py> [--dry] [--no-upload] [--remove-others]
//
// 1. Uploads each unit PDF to the private `content` bucket at <programme>/<CODE>/unit-NN.pdf (upsert, so re-runs are safe).
// 2. In ONE transaction (rolled back with --dry):
//    - keeps the target programme row, its semesters and batches; with --remove-others, removes every other programme
//      moves every enrolment / application / mentor assignment / study group from the removed programmes to the
//      target programme (same intake label, else the newest batch) so existing accounts keep working;
//    - deletes all subjects of the target programme (sample ones or a previous import) and creates them from the bundle:
//      subject → module per block → "Video lectures" chapter (Drive videos + in-video checkpoints) + one chapter per unit
//      (SLM PDF, key terms, end-of-unit quiz) → block assignment + block discussion thread; question bank (MCQ for
//      quizzes, descriptive exam-only for papers); subject practice test and internal assessment.
//    - gives the sample faculty accounts the new subjects so the faculty screens have something to show.
import fs from "node:fs";
import path from "node:path";
import { randomUUID as uuid } from "node:crypto";
import pg from "pg";
import { config } from "dotenv";

config({ path: new URL("../../.env", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1") });
const [outDir, ...flags] = process.argv.slice(2);
const DRY = flags.includes("--dry");
const bundle = JSON.parse(fs.readFileSync(path.join(outDir, "bundle.json"), "utf8"));
const PROG = bundle.programme;
const now = new Date().toISOString();

let seed = 20261222;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const pad = (n) => String(n).padStart(2, "0");

// ---------- 1. upload unit PDFs ----------
async function upload() {
  const files = bundle.subjects.flatMap((s) => [...s.blocks.flatMap((b) => b.units.filter((u) => u.pdf).map((u) => u.pdf)), ...(s.lab ? [s.lab] : [])]);
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  let done = 0;
  const work = [...files];
  async function worker() {
    for (let f; (f = work.shift()); ) {
      const body = fs.readFileSync(path.join(outDir, f));
      for (let attempt = 1; ; attempt++) {
        const r = await fetch(`${base}/storage/v1/object/content/${PROG.toLowerCase()}/${f}`, {
          method: "POST", body, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/pdf", "x-upsert": "true", "Cache-Control": "3600" },
        });
        if (r.ok) break;
        if (attempt >= 3) throw new Error(`upload ${f}: ${r.status} ${(await r.text()).slice(0, 200)}`);
      }
      if (++done % 25 === 0) console.log(`  uploaded ${done}/${files.length}`);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log(`uploaded ${done} PDFs`);
}

// ---------- 2. database ----------
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const q = (sql, params) => db.query(sql, params).then((r) => r.rows);
async function insert(table, rows) {
  // Rows of one table can carry different keys (a checkpoint quiz has video fields a unit quiz lacks), so insert each
  // key set with its own column list: other columns keep their defaults instead of being dropped or nulled.
  const groups = new Map();
  for (const r of rows) {
    const sig = Object.keys(r).sort().join(",");
    if (!groups.has(sig)) groups.set(sig, []);
    groups.get(sig).push(r);
  }
  for (const [sig, grp] of groups) {
    const list = sig.split(",").map((c) => `"${c}"`).join(", ");
    for (let i = 0; i < grp.length; i += 500) {
      await q(`insert into public.${table} (${list}) select ${list} from jsonb_populate_recordset(null::public.${table}, $1::jsonb)`, [JSON.stringify(grp.slice(i, i + 500))]);
    }
  }
}

function difficulty(bloom) { return !bloom ? "medium" : ["L1", "L2"].includes(bloom) ? "easy" : bloom === "L3" ? "medium" : "hard"; }
const videoTitle = (v) => `${v.label} · ${v.title.replace(/\.mp4$/i, "").replace(/\s*\(1080p\)/i, "").replace(/_/g, " ").replace(/\s+/g, " ").trim()}`;

async function build() {
  await db.connect();
  await q("begin");
  try {
    const [prog] = await q("select id from programs where code = $1", [PROG]);
    if (!prog) throw new Error(`programme ${PROG} not found`);
    const P = prog.id;
    const [admin] = await q("select id from profiles where 'super_admin' = any(roles::text[]) order by created_at limit 1");
    const author = admin.id;
    const sems = Object.fromEntries((await q("select number, id from semesters where program_id = $1", [P])).map((r) => [r.number, r.id]));
    // other programmes are removed only with --remove-others (used once, to replace the demo programmes with BBA)
    const others = flags.includes("--remove-others") ? await q("select id, code from programs where id <> $1", [P]) : [];
    const otherIds = others.map((o) => o.id);
    console.log(`removing programmes: ${others.map((o) => o.code).join(", ") || "none"}`);

    // --- move people off the programmes that go away (only those; other programmes' people stay put) ---
    if (otherIds.length) {
      await q(`create temp table bmap on commit drop as
        select b.id as old, coalesce(
          (select nb.id from batches nb where nb.program_id = $1 and nb.intake_label = b.intake_label limit 1),
          (select nb.id from batches nb where nb.program_id = $1 order by nb.start_date desc nulls last limit 1)) as new
        from batches b where b.program_id = any($2::uuid[])`, [P, otherIds]);
      const moved = await q(`update enrolments e set program_id = $1, batch_id = m.new, current_semester = least(e.current_semester, 3)
        from bmap m where e.batch_id = m.old returning e.id`, [P]);
      await q("update enrolments set program_id = $1 where program_id = any($2::uuid[])", [P, otherIds]);
      await q("update applications a set batch_id = m.new from bmap m where a.batch_id = m.old");
      await q("update applications set program_id = $1 where program_id = any($2::uuid[])", [P, otherIds]);
      await q("update mentor_assignments x set batch_id = m.new from bmap m where x.batch_id = m.old");
      await q("update groups x set batch_id = m.new from bmap m where x.batch_id = m.old and x.subject_id is null");
      console.log(`moved ${moved.length} enrolments to ${PROG}`);
    }

    // --- remove old subjects (target programme's sample subjects + everything of the other programmes) ---
    const facultyIds = (await q("select distinct faculty_id from subject_faculty")).map((r) => r.faculty_id);
    const dropSubjects = `(select id from subjects where program_id = $1 or program_id = any($2::uuid[]))`;
    await q(`delete from feedback_forms where subject_id in ${dropSubjects}
      or batch_semester_id in (select bs.id from batch_semesters bs join batches b on b.id = bs.batch_id where b.program_id = any($2::uuid[]))`, [P, otherIds]);
    // papers cascade from subjects, but exams / exam attempts that use them do not
    const dropPapers = `(select id from papers where subject_id in ${dropSubjects})`;
    await q(`delete from exam_attempts where paper_id in ${dropPapers}`, [P, otherIds]);
    await q(`delete from exams where paper_id in ${dropPapers} or subject_id in ${dropSubjects}`, [P, otherIds]);
    await q(`delete from groups where subject_id in ${dropSubjects} or batch_id in (select id from batches where program_id = any($2::uuid[]))`, [P, otherIds]);
    const gone = await q("delete from subjects where program_id = $1 returning id", [P]);
    if (otherIds.length) await q("delete from programs where id = any($1::uuid[])", [otherIds]);
    console.log(`deleted ${gone.length} old ${PROG} subjects`);

    // --- build ---
    const T = { subjects: [], modules: [], chapters: [], content_items: [], question_bank: [], quizzes: [], assignments: [], forum_threads: [], subject_faculty: [] };
    const stats = [];
    for (const s of bundle.subjects) {
      const sid = uuid();
      const nUnits = s.blocks.reduce((n, b) => n + b.units.length, 0);
      const nVideos = s.blocks.reduce((n, b) => n + b.videos.length, 0);
      T.subjects.push({ id: sid, program_id: P, semester_id: sems[s.sem], code: s.code, name: s.name, credits: 4, type: "core",
        description: `${s.blocks.length} blocks · ${nUnits} units of self-learning material${nVideos ? ` · ${nVideos} video lectures` : ""} · end-of-unit quizzes, block assignments, a practice test and an internal assessment.` });
      const unitChapter = {}; // unit no → chapter id
      const blockOf = {}; // unit no → block no
      const blockFirst = {}; // block no → first unit chapter id (for questions tagged by block)
      let firstUnit = true;
      for (const b of s.blocks) {
        const mid = uuid();
        T.modules.push({ id: mid, subject_id: sid, order: b.n, title: b.title, description: `Units ${b.units[0].n}–${b.units.at(-1).n}` });
        let order = 0;
        if (b.videos.length) b.videoChapter = { id: uuid(), module_id: mid, order: ++order, title: `Video lectures · Block ${b.n}`, unlock_rule: { type: "none" }, estimated_hours: Math.max(1, Math.round(b.videos.length * 0.4)) };
        if (b.videoChapter) T.chapters.push(b.videoChapter);
        for (const u of b.units) {
          const cid = uuid();
          unitChapter[u.n] = cid; blockOf[u.n] = b.n; blockFirst[b.n] ??= cid;
          T.chapters.push({ id: cid, module_id: mid, order: ++order, title: `Unit ${u.n}: ${u.title}`, unlock_rule: { type: "none" }, estimated_hours: u.pages ? Math.max(1, Math.round(u.pages / 8)) : 2 });
          let io = 0;
          const item = (o) => T.content_items.push({ id: uuid(), chapter_id: cid, order: ++io, published_at: now, is_downloadable: false, created_by: author, version: 1, ...o });
          if (u.pdf) item({ type: "pdf", title: `Unit ${u.n} study material`, file_ref: `${PROG.toLowerCase()}/${u.pdf}` });
          if (u.keyterms.length) item({ type: "reading", title: "Key terms in this unit", duration_seconds: 300, transcript: u.keyterms.map((g) => `- **${g.term}**: ${g.meaning}`).join("\n") });
          if (firstUnit && s.glossary.length) {
            item({ type: "reading", title: `${s.name}: glossary`, duration_seconds: 900, transcript: [...s.glossary].sort((a, z) => a.term.localeCompare(z.term)).map((g) => `- **${g.term}**: ${g.meaning}`).join("\n") });
          }
          if (firstUnit) (s.links ?? []).forEach((url, i) => item({ type: "link", title: `Additional reading ${i + 1}: ${new URL(url).hostname.replace(/^www\./, "")}`, primary_url: url }));
          firstUnit = false;
        }
      }
      // question bank
      const mcqByUnit = {}, mcqByBlock = {}, descByBlock = {};
      for (const m of s.mcq) {
        const id = uuid();
        const opts = shuffle(m.choices.map((text, i) => ({ text, right: i === 0 }))).map((o, i) => ({ id: "abcd"[i], text: o.text, right: o.right }));
        const bn = m.block ?? (m.unit ? blockOf[m.unit] : null);
        T.question_bank.push({ id, subject_id: sid, chapter_id: m.unit ? unitChapter[m.unit] : bn ? blockFirst[bn] : null, type: "mcq", difficulty: difficulty(m.bloom), marks: 1, exam_only: false, created_by: author,
          body: { text: m.text, options: opts.map(({ id: oid, text }) => ({ id: oid, text })) }, answer: { correct: opts.filter((o) => o.right).map((o) => o.id) },
          tags: ["mcq", s.code, ...(m.unit ? [`unit-${m.unit}`] : []), ...(m.block ? [`block-${m.block}`] : []), ...(m.bloom ? [m.bloom] : []), ...(m.co ? [`CO${m.co}`] : [])] });
        (mcqByUnit[m.unit] ??= []).push(id);
        if (bn) (mcqByBlock[bn] ??= []).push(id);
      }
      for (const d of s.descriptive) {
        const id = uuid();
        const bn = d.block ?? (d.unit ? blockOf[d.unit] : null);
        T.question_bank.push({ id, subject_id: sid, chapter_id: d.unit ? unitChapter[d.unit] : bn ? blockFirst[bn] : null, type: d.marks <= 5 ? "short" : "long", difficulty: difficulty(d.bloom), marks: d.marks, exam_only: true, created_by: author,
          body: { text: d.text }, answer: d.pointer ? { model: d.pointer } : null,
          tags: ["descriptive", s.code, ...(d.unit ? [`unit-${d.unit}`] : []), ...(d.block ? [`block-${d.block}`] : []), ...(d.bloom ? [d.bloom] : []), ...(d.co ? [`CO${d.co}`] : [])] });
        if (bn) (descByBlock[bn] ??= []).push(d);
      }
      // quizzes, assignments, discussions
      const quiz = (o) => T.quizzes.push({ id: uuid(), subject_id: sid, randomise: true, published: true, created_by: author, is_embedded_in_video: false, ...o });
      let checkpoints = 0, unitQuizzes = 0, assignments = 0;
      for (const b of s.blocks) {
        const blockPool = mcqByBlock[b.n] ?? [];
        for (const u of b.units) {
          const own = mcqByUnit[u.n] ?? [];
          const useBlock = own.length < 5;
          const pool = useBlock ? blockPool.length : own.length;
          if (!pool) continue;
          quiz({ chapter_id: unitChapter[u.n], title: `Unit ${u.n} quiz`, quiz_type: "chapter_end", attempts_allowed: 3, pass_percent: 40, time_limit_minutes: 15,
            selection_rules: { count: Math.min(10, pool), ...(useBlock ? { chapter_ids: b.units.map((x) => unitChapter[x.n]) } : {}) } });
          unitQuizzes++;
        }
        if (b.videoChapter) {
          let vo = 0;
          for (const v of b.videos) {
            const cid = uuid();
            T.content_items.push({ id: cid, chapter_id: b.videoChapter.id, order: ++vo, type: "video", title: videoTitle(v), primary_url: `https://drive.google.com/file/d/${v.id}/view`,
              published_at: now, is_downloadable: false, created_by: author, version: 1 });
            if (blockPool.length >= 2) {
              quiz({ chapter_id: b.videoChapter.id, content_item_id: cid, title: "Checkpoint", quiz_type: "video_checkpoint", is_embedded_in_video: true, video_timestamp: 180,
                question_ids: shuffle(blockPool).slice(0, 2), selection_rules: { count: 2 }, attempts_allowed: 99, pass_percent: 0 });
              checkpoints++;
            }
          }
        }
        const ds = descByBlock[b.n] ?? [];
        let pick = [...shuffle(ds.filter((d) => d.marks <= 5)), ...shuffle(ds.filter((d) => d.marks > 5))].slice(0, 3);
        // the question bank has no descriptive questions for this block: ask for an applied note on its units instead
        if (!pick.length) pick = [{ text: `Choose one topic from this block (${b.units.map((u) => u.title).join("; ")}) and write an applied note of 800–1,000 words: explain the concept, then show how an Indian company uses it.`, marks: 15 }];
        if (pick.length) {
          const max = pick.reduce((n, d) => n + d.marks, 0);
          T.assignments.push({ id: uuid(), subject_id: sid, chapter_id: unitChapter[b.units.at(-1).n], title: `${b.title.split(":")[0]} assignment`, max_marks: max, created_by: author,
            instructions: `Answer all questions in your own words. Use examples from Indian businesses where you can, and upload one PDF.\n\n${pick.map((d, i) => `${i + 1}. ${d.text} (${d.marks} marks)`).join("\n")}`,
            rubric: [{ criterion: "Understanding of concepts", max: Math.round(max * 0.4) }, { criterion: "Application and examples", max: Math.round(max * 0.4) }, { criterion: "Structure and presentation", max: max - 2 * Math.round(max * 0.4) }] });
          assignments++;
        }
        T.forum_threads.push({ id: uuid(), subject_id: sid, module_id: T.modules.find((m) => m.subject_id === sid && m.order === b.n).id, author_id: author, pinned: true,
          title: `${b.title}: questions and discussion`, body: `Use this thread for questions about ${b.title} (units ${b.units[0].n}–${b.units.at(-1).n}). Share examples, ask about anything unclear in the study material or the lectures, and help each other. Faculty will answer here.` });
      }
      if (s.lab) {
        const mid = uuid(), cid = uuid();
        T.modules.push({ id: mid, subject_id: sid, order: s.blocks.length + 1, title: "Lab work", description: "Practical exercises for this subject" });
        T.chapters.push({ id: cid, module_id: mid, order: 1, title: "Lab manual and practical record", unlock_rule: { type: "none" }, estimated_hours: 10 });
        T.content_items.push({ id: uuid(), chapter_id: cid, order: 1, type: "pdf", title: `${s.name}: lab manual`, file_ref: `${PROG.toLowerCase()}/${s.lab}`, published_at: now, is_downloadable: false, created_by: author, version: 1 });
        T.assignments.push({ id: uuid(), subject_id: sid, chapter_id: cid, title: "Lab record", max_marks: 20, created_by: author,
          instructions: "Work through the exercises in the lab manual. For each one, record the aim, your program or solution, its output (screenshots are fine) and what you learned. Upload the full record as one PDF.",
          rubric: [{ criterion: "Exercises completed", max: 8 }, { criterion: "Correct, working solutions", max: 8 }, { criterion: "Presentation of the record", max: 4 }] });
        T.forum_threads.push({ id: uuid(), subject_id: sid, module_id: mid, author_id: author, pinned: true, title: "Lab work: questions and help",
          body: "Stuck on a lab exercise? Post your code and the error you see here. Faculty and classmates will help." });
        assignments++;
      }
      const total = s.mcq.length;
      if (total) {
        quiz({ chapter_id: null, title: `${s.name}: practice test`, quiz_type: "practice", attempts_allowed: 5, pass_percent: 40, time_limit_minutes: 30, selection_rules: { count: Math.min(25, total) } });
        quiz({ chapter_id: null, title: `${s.name}: internal assessment (MCQ)`, quiz_type: "term", attempts_allowed: 1, randomise: true, pass_percent: 40, time_limit_minutes: 60, selection_rules: { count: Math.min(40, total) } });
      }
      facultyIds.forEach((f, i) => { if (bundle.subjects.indexOf(s) % facultyIds.length === i) T.subject_faculty.push({ id: uuid(), subject_id: sid, faculty_id: f, batch_id: null }); });
      stats.push({ code: s.code, blocks: s.blocks.length, units: nUnits, videos: nVideos, mcq: s.mcq.length, descriptive: s.descriptive.length, unitQuizzes, checkpoints, assignments });
    }
    for (const t of ["subjects", "modules", "chapters", "content_items", "question_bank", "quizzes", "assignments", "forum_threads", "subject_faculty"]) {
      await insert(t, T[t]);
      console.log(`  ${t}: ${T[t].length}`);
    }
    console.table(stats);
    if (DRY) { await q("rollback"); console.log("dry run: rolled back"); }
    else { await q("commit"); console.log("committed"); }
  } catch (e) {
    await q("rollback").catch(() => {});
    throw e;
  } finally {
    await db.end();
  }
}

if (!flags.includes("--no-upload") && !DRY) await upload();
await build();
