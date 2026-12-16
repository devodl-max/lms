// Daily transcription job: every published video without subtitles is transcribed ONCE with open-source
// Whisper (faster-whisper, scripts/transcribe.py) and gets a downloadable transcript + WebVTT subtitles.
//
//   node scripts/transcribe-videos.mjs                 process up to TRANSCRIBE_LIMIT new videos (default 5)
//   node scripts/transcribe-videos.mjs --item <id>     (re)process one video
//   node scripts/transcribe-videos.mjs --retry-failed  also retry videos that failed before
//
// Env (root .env locally, repository secrets in GitHub Actions): DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY,
// and for Google Drive sources GOOGLE_SERVICE_ACCOUNT_JSON (drive.readonly) or GOOGLE_DRIVE_API_KEY.
// Optional: WHISPER_MODEL (tiny|base|small, default base), WHISPER_LANGUAGE (default auto), PYTHON (default python).
// Runs where CPU time is free: .github/workflows/transcribe-videos.yml schedules it daily on GitHub Actions.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createSign } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import dotenv from 'dotenv';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });
const args = process.argv.slice(2);
const ITEM = args.includes('--item') ? args[args.indexOf('--item') + 1] : null;
const RETRY = args.includes('--retry-failed');
const LIMIT = Number(process.env.TRANSCRIBE_LIMIT ?? 5);
const MODEL = process.env.WHISPER_MODEL ?? 'base';
const PY = process.env.PYTHON ?? 'python';

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

// ---------------- sources ----------------
const isDrive = (u) => !!u && /^https:\/\/(drive|docs)\.google\.com\//i.test(u);
const driveId = (u) => u?.match(/\/d\/([A-Za-z0-9_-]{10,})/)?.[1] ?? u?.match(/[?&]id=([A-Za-z0-9_-]{10,})/)?.[1] ?? null;
const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function driveToken() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  const sa = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const c = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = createSign('RSA-SHA256').update(`${h}.${c}`).sign(sa.private_key.replace(/\\n/g, '\n'));
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${h}.${c}.${b64url(sig)}` }) });
  if (!res.ok) throw new Error(`Google token failed ${res.status}`);
  return (await res.json()).access_token;
}

async function sourceResponse(item) {
  if (item.file_ref) {
    const res = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/content/${item.file_ref.split('/').map(encodeURIComponent).join('/')}`, { headers: { Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`, apikey: process.env.SUPABASE_SECRET_KEY } });
    return res;
  }
  const u = item.primary_url;
  if (isDrive(u)) {
    const id = driveId(u);
    if (!id) throw new Error('Not a Google Drive file link');
    const token = await driveToken();
    const key = process.env.GOOGLE_DRIVE_API_KEY;
    if (!token && !key) throw new Error('Google Drive is not configured (GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_DRIVE_API_KEY)');
    return fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true${!token ? `&key=${key}` : ''}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  }
  if (!u || /\.m3u8(\?|$)/i.test(u) || /youtube\.com|youtu\.be|vimeo\.com/i.test(u)) return null; // streaming services: not downloadable
  return fetch(u);
}

// ---------------- output formats ----------------
const ts = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = (s % 60).toFixed(3).padStart(6, '0'); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${sec}`; };
const toVtt = (segs) => 'WEBVTT\n\n' + segs.map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${s.text}\n`).join('\n');
function toText(segs) {
  // Paragraph every ~60 seconds, each with its timestamp, so the downloaded transcript is readable.
  const paras = [];
  let cur = null;
  for (const s of segs) {
    if (!cur || s.start - cur.start > 60) { cur = { start: s.start, text: [] }; paras.push(cur); }
    cur.text.push(s.text);
  }
  return paras.map((p) => `[${ts(p.start).slice(0, 8)}] ${p.text.join(' ')}`).join('\n\n');
}

function runWhisper(file) {
  return new Promise((resolve, reject) => {
    const argv = [path.join(ROOT, 'scripts', 'transcribe.py'), file, '--model', MODEL];
    if (process.env.WHISPER_LANGUAGE) argv.push('--language', process.env.WHISPER_LANGUAGE);
    const p = spawn(PY, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`whisper exited ${code}: ${err.slice(-400)}`))));
  });
}

// ---------------- main ----------------
await db.connect();
let processed = 0, failed = 0, skipped = 0;
try {
  const { rows } = ITEM
    ? await db.query(`select id, title, primary_url, file_ref, transcript from public.content_items where id = $1`, [ITEM])
    : await db.query(`select id, title, primary_url, file_ref, transcript from public.content_items
                       where type = 'video' and deleted_at is null and published_at is not null and subtitles_vtt is null
                         and (transcript_status is null or transcript_status = 'pending' ${RETRY ? "or transcript_status = 'failed'" : ''})
                       order by created_at limit $1`, [LIMIT]);
  console.log(`${rows.length} video(s) to transcribe with model "${MODEL}"`);
  for (const item of rows) {
    const tmp = path.join(os.tmpdir(), `ssu-video-${item.id}`);
    try {
      const res = await sourceResponse(item);
      if (!res) {
        await db.query(`update public.content_items set transcript_status = 'skipped', transcript_error = 'Streaming source (YouTube / HLS) cannot be transcribed; add the file to Google Drive' where id = $1`, [item.id]);
        skipped++; console.log(`skip  ${item.title} (streaming source)`); continue;
      }
      if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`);
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
      const t0 = Date.now();
      const r = await runWhisper(tmp);
      if (!r.segments.length) throw new Error('no speech detected');
      const keepManual = item.transcript && item.transcript.trim().length > 0;
      await db.query(`update public.content_items set subtitles_vtt = $2, transcript = case when $3 then transcript else $4 end, transcript_status = 'done', transcript_error = null, transcribed_at = now() where id = $1`,
        [item.id, toVtt(r.segments), keepManual, toText(r.segments)]);
      processed++;
      console.log(`done  ${item.title}: ${r.segments.length} segments, ${Math.round(r.duration)}s audio, ${Math.round((Date.now() - t0) / 1000)}s, language ${r.language}`);
    } catch (e) {
      failed++;
      await db.query(`update public.content_items set transcript_status = 'failed', transcript_error = $2 where id = $1`, [item.id, String(e.message ?? e).slice(0, 500)]);
      console.log(`fail  ${item.title}: ${e.message ?? e}`);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
} finally {
  await db.end();
}
console.log(`processed ${processed}, failed ${failed}, skipped ${skipped}`);
if (failed && !processed) process.exitCode = 1;
