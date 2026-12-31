// Fills content_items.duration_seconds for Drive lecture videos from the MP4 header (moov/mvhd in the first bytes;
// every SSU lecture file has its index at the start), then sets each chapter's estimated_hours from its videos
// (+ 20 min per study-material PDF). Only rows with a missing duration are touched unless --all.
//
//   node scripts/video-units/durations.mjs <key.json> [BBA|MCA ...] [--all]
import { createSign } from 'node:crypto';
import fs from 'node:fs';
import pg from 'pg';
import { config } from 'dotenv';
config();
const [keyFile, ...rest] = process.argv.slice(2);
const progs = rest.filter((x) => !x.startsWith('--'));
const ALL = rest.includes('--all');
const sa = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
const b64 = (x) => Buffer.from(x).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const h = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), c = b64(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: sa.token_uri, iat: now, exp: now + 3600 }));
const sg = createSign('RSA-SHA256'); sg.update(`${h}.${c}`);
const { access_token: T } = await (await fetch(sa.token_uri, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${h}.${c}.${sg.sign(sa.private_key, 'base64url')}` }) })).json();

/** Duration in seconds from an MP4 header buffer (mvhd inside moov), or null. */
function mp4Duration(buf) {
  let o = 0;
  while (o + 8 <= buf.length) {
    let size = buf.readUInt32BE(o); const type = buf.toString('latin1', o + 4, o + 8); let hdr = 8;
    if (size === 1) { size = Number(buf.readBigUInt64BE(o + 8)); hdr = 16; }
    if (type === 'moov') {
      const end = Math.min(buf.length, o + size); let p = o + hdr;
      while (p + 8 <= end) {
        const s = buf.readUInt32BE(p), t = buf.toString('latin1', p + 4, p + 8);
        if (t === 'mvhd') {
          const v = buf[p + 8];
          const [scale, dur] = v === 1 ? [buf.readUInt32BE(p + 28), Number(buf.readBigUInt64BE(p + 32))] : [buf.readUInt32BE(p + 20), buf.readUInt32BE(p + 24)];
          return scale ? Math.round(dur / scale) : null;
        }
        if (s < 8) break; p += s;
      }
      return null;
    }
    if (size < 8) break; o += size;
  }
  return null;
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const rows = await q(`select i.id, substring(i.primary_url from '/d/([^/]+)') fid from content_items i join chapters c on c.id = i.chapter_id join modules m on m.id = c.module_id
  join subjects s on s.id = m.subject_id join programs p on p.id = s.program_id where i.type = 'video' and i.deleted_at is null and i.primary_url like 'https://drive.google.com/%'
  and ($1::text[] is null or p.code = any($1)) and ($2 or i.duration_seconds is null)`, [progs.length ? progs : null, ALL]);
console.log(`${rows.length} videos`);
let ok = 0, bad = 0;
const work = [...rows];
async function worker() {
  for (let r; (r = work.shift()); ) {
    try {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${r.fid}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${T}`, Range: 'bytes=0-262143' } });
      const d = mp4Duration(Buffer.from(await res.arrayBuffer()));
      if (d && d > 0) { await q(`update content_items set duration_seconds = $2 where id = $1`, [r.id, d]); ok++; } else bad++;
    } catch { bad++; }
    if ((ok + bad) % 100 === 0) console.log(`  ${ok + bad}/${rows.length}`);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
// Chapter time = its videos + 20 min per PDF, rounded to the half hour (at least 0.5 h).
await q(`update chapters c set estimated_hours = greatest(0.5, round(((coalesce(x.secs, 0) / 3600.0) + x.pdfs * (20 / 60.0)) * 2) / 2)
  from (select chapter_id, sum(duration_seconds) filter (where type = 'video') secs, count(*) filter (where type = 'pdf') pdfs from content_items where deleted_at is null group by chapter_id) x
  where x.chapter_id = c.id`);
console.log(`durations: ${ok} set, ${bad} unreadable`);
await db.end();
