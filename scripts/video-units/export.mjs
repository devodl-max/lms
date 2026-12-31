// Exports the structure the video→unit matcher needs and downloads each unit's study-material PDF.
//   node scripts/video-units/export.mjs <workdir> BBC101 [BBC102 ...]
// Writes <workdir>/structure.json: [{code, blocks: [{module_id, order, title, video_chapter_id, units: [{chapter_id, order, title, keyterms, pdf}],
// videos: [{id, order, title, duration}]}]}] and <workdir>/pdf/<code>/<chapter_id>.pdf
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
config();
const [work, ...codes] = process.argv.slice(2);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const out = [];
for (const code of codes) {
  const [subj] = await q(`select id, code, name from subjects where code = $1`, [code]);
  const blocks = [];
  for (const m of await q(`select id, "order", title from modules where subject_id = $1 order by "order"`, [subj.id])) {
    const chs = await q(`select id, "order", title from chapters where module_id = $1 order by "order"`, [m.id]);
    const b = { module_id: m.id, order: m.order, title: m.title, video_chapter_ids: [], units: [], videos: [] };
    for (const c of chs) {
      const items = await q(`select id, type, title, "order", duration_seconds, file_ref, transcript from content_items where chapter_id = $1 and deleted_at is null order by "order"`, [c.id]);
      const vids = items.filter((i) => i.type === 'video');
      if (/^unit\s*\d+/i.test(c.title)) {
        const pdf = items.find((i) => i.type === 'pdf' && i.file_ref);
        let pdfPath = null;
        if (pdf) {
          pdfPath = path.join(work, 'pdf', code, `${c.id}.pdf`);
          if (!fs.existsSync(pdfPath)) {
            const { data, error } = await supabase.storage.from('content').download(pdf.file_ref);
            if (!error) { fs.mkdirSync(path.dirname(pdfPath), { recursive: true }); fs.writeFileSync(pdfPath, Buffer.from(await data.arrayBuffer())); } else pdfPath = null;
          }
        }
        b.units.push({ chapter_id: c.id, order: c.order, title: c.title, keyterms: items.filter((i) => i.type === 'reading').map((i) => i.transcript ?? '').join('\n'), pdf: pdfPath, videos_already: vids.length });
      }
      if (vids.length && !/^unit\s*\d+/i.test(c.title)) {
        b.video_chapter_ids.push(c.id);
        for (const v of vids) b.videos.push({ id: v.id, chapter_id: c.id, order: v.order, title: v.title, duration: v.duration_seconds });
      }
    }
    blocks.push(b);
  }
  out.push({ code, name: subj.name, blocks });
  console.log(code, blocks.map((b) => `B${b.order}: ${b.units.length} units, ${b.videos.length} videos`).join(' | '));
}
fs.mkdirSync(work, { recursive: true });
fs.writeFileSync(path.join(work, 'structure.json'), JSON.stringify(out, null, 1));
await db.end();
