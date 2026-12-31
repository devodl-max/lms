// Downloads the first MB of each lecture video of the given subjects (Drive service account, byte range) so
// intros.py can transcribe the opening. Skips videos already in the intros cache. Keeps at most --ahead files on disk.
//
//   node scripts/video-units/fetch-heads.mjs <key.json> <outdir> <cache.json> BBC101 [BBC102 ...] [--mb 30] [--ahead 4]
import { createSign } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { config } from 'dotenv';
config();
const [keyFile, outDir, cacheFile, ...rest] = process.argv.slice(2);
const opt = (k, d) => (rest.includes(k) ? Number(rest[rest.indexOf(k) + 1]) : d);
const codes = rest.filter((x, i) => !x.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--')));
const MB = opt('--mb', 30), AHEAD = opt('--ahead', 4);
const sa = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
const b64 = (x) => Buffer.from(x).toString('base64url');
async function token() {
  const now = Math.floor(Date.now() / 1000);
  const h = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), c = b64(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: sa.token_uri, iat: now, exp: now + 3600 }));
  const s = createSign('RSA-SHA256'); s.update(`${h}.${c}`);
  const r = await (await fetch(sa.token_uri, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${h}.${c}.${s.sign(sa.private_key, 'base64url')}` }) })).json();
  return { t: r.access_token, at: Date.now() };
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const { rows } = await db.query(`select i.id, substring(i.primary_url from '/d/([^/]+)') fid from content_items i join chapters c on c.id = i.chapter_id join modules m on m.id = c.module_id
  join subjects s on s.id = m.subject_id where s.code = any($1) and i.type = 'video' and i.deleted_at is null order by s.code, m."order", c."order", i."order"`, [codes]);
await db.end();
fs.mkdirSync(outDir, { recursive: true });
const cached = () => (fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {});
let tk = await token();
let n = 0;
for (const r of rows) {
  if (cached()[r.id]?.text != null) continue;
  while (fs.readdirSync(outDir).filter((f) => f.endsWith('.mp4')).length >= AHEAD) await new Promise((s) => setTimeout(s, 3000));
  if (Date.now() - tk.at > 50 * 60e3) tk = await token();
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${r.fid}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${tk.t}`, Range: `bytes=0-${MB * 1048576 - 1}` } });
      if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(path.join(outDir, `${r.id}.part`), buf);
      fs.renameSync(path.join(outDir, `${r.id}.part`), path.join(outDir, `${r.id}.mp4`));
      console.log(`${++n} ${r.id} ${(buf.length / 1048576).toFixed(0)}MB`);
      break;
    } catch (e) { console.error(`retry ${r.id}: ${e.message}`); await new Promise((s) => setTimeout(s, 5000)); }
  }
}
console.log('fetch done');
