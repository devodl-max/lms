// Check every lecture video's Drive file: metadata readable, is a video, first bytes downloadable.
import { createSign } from "node:crypto"; import fs from "node:fs"; import pg from "pg"; import { config } from "dotenv";
config({ path: ".env" });
const sa = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const b64 = (b) => Buffer.from(b).toString("base64url"); const now = Math.floor(Date.now()/1000);
const h = b64(JSON.stringify({alg:"RS256",typ:"JWT"})), c = b64(JSON.stringify({iss:sa.client_email,scope:"https://www.googleapis.com/auth/drive.readonly",aud:sa.token_uri,iat:now,exp:now+3600}));
const s = createSign("RSA-SHA256"); s.update(`${h}.${c}`);
const { access_token: t } = await (await fetch(sa.token_uri,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:`${h}.${c}.${b64(s.sign(sa.private_key))}`})})).json();
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } }); await db.connect();
const { rows } = await db.query(`select i.id, i.title, s.code, p.code prog, substring(i.primary_url from '/d/([^/]+)') fid from content_items i join chapters c on c.id=i.chapter_id join modules m on m.id=c.module_id join subjects s on s.id=m.subject_id join programs p on p.id=s.program_id where i.type='video' and i.deleted_at is null`);
await db.end();
const A = { headers: { Authorization: `Bearer ${t}` } };
const bad = []; let ok = 0, i = 0;
async function check(r) {
  if (!r.fid) return bad.push({ ...r, why: "no Drive id" });
  try {
    const m = await fetch(`https://www.googleapis.com/drive/v3/files/${r.fid}?supportsAllDrives=true&fields=mimeType,size,capabilities/canDownload`, A);
    if (!m.ok) return bad.push({ ...r, why: `meta ${m.status}` });
    const j = await m.json();
    if (!String(j.mimeType).startsWith("video/")) return bad.push({ ...r, why: `type ${j.mimeType}` });
    if (j.capabilities && j.capabilities.canDownload === false) return bad.push({ ...r, why: "cannot download" });
    if (i++ % 25 === 0) { // byte-range spot check on every 25th
      const b = await fetch(`https://www.googleapis.com/drive/v3/files/${r.fid}?alt=media&supportsAllDrives=true`, { headers: { ...A.headers, Range: "bytes=0-1023" } });
      await b.arrayBuffer();
      if (b.status !== 206) return bad.push({ ...r, why: `range ${b.status}` });
    }
    ok++;
  } catch (e) { bad.push({ ...r, why: String(e).slice(0, 80) }); }
}
const q = [...rows]; await Promise.all(Array.from({ length: 12 }, async () => { while (q.length) await check(q.shift()); }));
console.log(JSON.stringify({ total: rows.length, ok, bad: bad.length, byProg: rows.reduce((a, r) => ((a[r.prog] = (a[r.prog] || 0) + 1), a), {}) }));
for (const b of bad.slice(0, 30)) console.log(b.prog, b.code, b.why, "|", b.title.slice(0, 60));
