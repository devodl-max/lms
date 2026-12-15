// Deterministic PRNG (mulberry32) so every seed run produces the same demo data.
import { createHash, randomBytes } from 'node:crypto';

let state = 20260715;
export function reseed(n) { state = n >>> 0; }

export function rnd() {
  state |= 0; state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const int = (min, max) => min + Math.floor(rnd() * (max - min + 1));
export const chance = (p) => rnd() < p;
export const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
  return a;
}
export const sample = (arr, n) => shuffle(arr).slice(0, n);

// deterministic uuid v4-shaped id from a string key (stable across runs)
export function uuidFrom(key) {
  const h = createHash('sha256').update('ssu-seed:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const hex = (n) => randomBytes(n).toString('hex');

// ---------- dates ----------
export const DAY = 86400000;
export const HOUR = 3600000;
export const MIN = 60000;
export const daysAgo = (d, h = 0) => new Date(Date.now() - d * DAY - h * HOUR);
export const daysFromNow = (d, h = 0) => new Date(Date.now() + d * DAY + h * HOUR);
/** 'YYYY-MM-DD HH:MM' in IST -> Date */
export const ist = (ymd, hm = '00:00') => new Date(`${ymd}T${hm}:00+05:30`);
export const addDays = (date, n) => new Date(date.getTime() + n * DAY);
export const ymd = (d) => d.toISOString().slice(0, 10);
/** today's calendar date in IST */
export function todayIST() { return new Date(Date.now() + 5.5 * HOUR).toISOString().slice(0, 10); }
export const between = (a, b) => new Date(a.getTime() + rnd() * (b.getTime() - a.getTime()));

export const IPS = ['103.21.58.14', '49.37.112.201', '122.176.41.9', '117.213.75.33', '157.49.218.6', '202.164.130.77', '43.252.33.190', '110.225.98.42'];
export const UAS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
];
