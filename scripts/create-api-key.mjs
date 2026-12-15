// Issues an API key for /api/v1/* and stores its sha256 hash in public.api_keys.
//   node scripts/create-api-key.mjs --name "University ERP" --scopes erp:read,erp:write
//   node scripts/create-api-key.mjs --name "Exam cell" --scopes exam:read,exam:write
//   node scripts/create-api-key.mjs --name "Mettl" --scopes proctoring:webhook
// Prints the key ONCE - it cannot be recovered from the hash.
import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const name = opt('--name', 'External system');
const scopes = opt('--scopes', 'erp:read').split(',').map((s) => s.trim()).filter(Boolean);

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) { console.error('SUPABASE_URL and SUPABASE_SECRET_KEY are required in .env'); process.exit(1); }

const key = 'ssu_' + randomBytes(24).toString('hex');
const row = { name, prefix: key.slice(0, 12), key_hash: createHash('sha256').update(key).digest('hex'), scopes, active: true };
const res = await fetch(`${url}/rest/v1/api_keys`, {
  method: 'POST',
  headers: { apikey: secret, authorization: `Bearer ${secret}`, 'content-type': 'application/json', prefer: 'return=representation' },
  body: JSON.stringify(row),
});
if (!res.ok) { console.error('insert failed', res.status, await res.text()); process.exit(1); }
const [saved] = await res.json();
console.log(`API key for "${name}" (id ${saved.id}) with scopes ${scopes.join(', ')}:\n\n  ${key}\n\nStore it now - only the hash is kept.`);
console.log(`\nTest: curl ${process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'}/api/v1/students -H "Authorization: Bearer ${key}"`);
