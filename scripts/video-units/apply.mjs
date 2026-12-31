// Applies plan.json from match.py: moves each lecture into the unit chapter it teaches, with its in-video checkpoint
// quizzes (and their questions), retitles it, then removes the emptied "Video lectures · Block n" chapters and renumbers.
// One transaction; a rollback file with the previous chapter / order / title of every touched row is written first.
//
//   node scripts/video-units/apply.mjs <workdir> [--subject BBC101] [--dry]
//   node scripts/video-units/apply.mjs <workdir> --rollback <rollback-file.json>
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { config } from 'dotenv';
config();
const [work, ...rest] = process.argv.slice(2);
const arg = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
const DRY = rest.includes('--dry');
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;

if (arg('--rollback')) {
  const rb = JSON.parse(fs.readFileSync(arg('--rollback'), 'utf8'));
  await q('begin');
  for (const c of rb.chapters) await q(`insert into chapters (id, module_id, "order", title, estimated_hours, unlock_rule) values ($1, $2, $3, $4, $5, $6) on conflict (id) do update set "order" = excluded."order", title = excluded.title`, [c.id, c.module_id, c.order, c.title, c.estimated_hours, c.unlock_rule]);
  for (const c of rb.chapter_orders) await q(`update chapters set "order" = $2 where id = $1`, [c.id, c.order]);
  for (const i of rb.items) await q(`update content_items set chapter_id = $2, "order" = $3, title = $4 where id = $1`, [i.id, i.chapter_id, i.order, i.title]);
  for (const x of rb.quizzes) await q(`update quizzes set chapter_id = $2 where id = $1`, [x.id, x.chapter_id]);
  for (const x of rb.questions) await q(`update question_bank set chapter_id = $2 where id = $1`, [x.id, x.chapter_id]);
  await q('commit');
  console.log('rolled back', rb.items.length, 'videos');
  await db.end(); process.exit(0);
}

let plan = JSON.parse(fs.readFileSync(path.join(work, 'plan.json'), 'utf8'));
if (arg('--subject')) plan = plan.filter((p) => p.subject === arg('--subject'));
if (!plan.length) { console.log('nothing to apply'); process.exit(0); }
const ids = plan.map((p) => p.id);
const fromChapters = [...new Set(plan.map((p) => p.from_chapter))];

// Rollback snapshot.
const rb = {
  at: new Date().toISOString(),
  items: await q(`select id, chapter_id, "order", title from content_items where id = any($1)`, [ids]),
  quizzes: await q(`select id, chapter_id from quizzes where content_item_id = any($1) or chapter_id = any($2)`, [ids, fromChapters]),
  questions: await q(`select id, chapter_id from question_bank where chapter_id = any($1)`, [fromChapters]),
  chapters: await q(`select id, module_id, "order", title, estimated_hours, unlock_rule from chapters where id = any($1)`, [fromChapters]),
  chapter_orders: await q(`select id, "order" from chapters where module_id in (select module_id from chapters where id = any($1))`, [fromChapters]),
};
const rbFile = path.join(work, `rollback-${Date.now()}.json`);
fs.writeFileSync(rbFile, JSON.stringify(rb));
console.log(`rollback snapshot: ${rbFile}`);

await q('begin');
try {
  for (const p of plan) {
    await q(`update content_items set chapter_id = $2, "order" = $3, title = $4 where id = $1`, [p.id, p.to_chapter, p.order, p.title]);
    const cps = await q(`update quizzes set chapter_id = $2 where content_item_id = $1 returning question_ids`, [p.id, p.to_chapter]);
    const qids = cps.flatMap((c) => c.question_ids ?? []);
    if (qids.length) await q(`update question_bank set chapter_id = $2 where id = any($1) and chapter_id = $3`, [qids, p.to_chapter, p.from_chapter]);
  }
  // Whatever still points at an emptied video chapter goes to the first unit of that block.
  let removed = 0;
  for (const ch of fromChapters) {
    const [{ n }] = await q(`select count(*)::int n from content_items where chapter_id = $1`, [ch]);
    if (n) { console.log(`keeping ${ch}: ${n} items left`); continue; }
    const [first] = await q(`select c2.id from chapters c join chapters c2 on c2.module_id = c.module_id and c2.id <> c.id where c.id = $1 order by c2."order" limit 1`, [ch]);
    if (!first) continue;
    await q(`update quizzes set chapter_id = $2 where chapter_id = $1`, [ch, first.id]);
    await q(`update question_bank set chapter_id = $2 where chapter_id = $1`, [ch, first.id]);
    await q(`update assignments set chapter_id = $2 where chapter_id = $1`, [ch, first.id]);
    await q(`update sessions set chapter_id = $2 where chapter_id = $1`, [ch, first.id]);
    await q(`update chapters set prerequisite_chapter_id = null where prerequisite_chapter_id = $1`, [ch]);
    await q(`delete from chapters where id = $1`, [ch]);
    removed++;
  }
  // Renumber chapters 1..n in each touched module; refresh time estimates (videos + 40 min per study-material PDF).
  for (const { module_id } of await q(`select distinct module_id from chapters where id = any($1::uuid[])`, [[...new Set(plan.map((p) => p.to_chapter))]])) {
    await q(`update chapters c set "order" = x.rn from (select id, row_number() over (order by "order") rn from chapters where module_id = $1) x where x.id = c.id`, [module_id]);
  }
  await q(`update chapters c set estimated_hours = greatest(0.5, round(((coalesce(x.secs, 0) / 3600.0) + x.pdfs * (40 / 60.0)) * 2) / 2)
    from (select chapter_id, sum(duration_seconds) filter (where type = 'video') secs, count(*) filter (where type = 'pdf') pdfs from content_items where deleted_at is null group by chapter_id) x
    where x.chapter_id = c.id and c.id = any($1::uuid[])`, [[...new Set(plan.map((p) => p.to_chapter))]]);
  if (DRY) { await q('rollback'); console.log(`dry run: would move ${plan.length} videos and remove ${removed} chapters`); }
  else { await q('commit'); console.log(`moved ${plan.length} videos, removed ${removed} empty video chapters`); }
} catch (e) {
  await q('rollback'); console.error('rolled back:', e.message); process.exitCode = 1;
}
await db.end();
