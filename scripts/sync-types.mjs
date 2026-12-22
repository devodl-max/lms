// Adds tables, columns and enum values that exist in the database but not yet in apps/web/src/lib/db/types.ts.
// Existing entries are left alone.   node scripts/sync-types.mjs
import 'dotenv/config';
import fs from 'node:fs';
import pg from 'pg';
const FILE = 'apps/web/src/lib/db/types.ts';
let src = fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n');
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
const cols = (await c.query(`select c.table_name t, c.column_name n, c.udt_name u, c.is_nullable = 'YES' nul, (c.column_default is not null or c.is_identity = 'YES') def
  from information_schema.columns c join information_schema.tables x using (table_schema, table_name)
  where c.table_schema = 'public' and x.table_type = 'BASE TABLE' and c.table_name not like '\\_%' order by 1, c.ordinal_position`)).rows;
const enums = (await c.query(`select t.typname n, array_agg(e.enumlabel::text order by e.enumsortorder) v from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace s on s.oid = t.typnamespace where s.nspname = 'public' group by 1`)).rows;
const fks = (await c.query(`select k.conname, k.conrelid::regclass::text t, k.confrelid::regclass::text rt, (select array_agg(a.attname::text) from unnest(k.conkey) x join pg_attribute a on a.attrelid = k.conrelid and a.attnum = x) c,
  (select array_agg(a.attname::text) from unnest(k.confkey) x join pg_attribute a on a.attrelid = k.confrelid and a.attnum = x) rc from pg_constraint k where k.contype = 'f' and k.connamespace = 'public'::regnamespace`)).rows;
await c.end();
const enumNames = new Set(enums.map((e) => e.n));
const base = (u) => { const arr = u.startsWith('_'); const b = arr ? u.slice(1) : u;
  const t = enumNames.has(b) ? `Database["public"]["Enums"]["${b}"]` : /^(int2|int4|int8|numeric|float4|float8)$/.test(b) ? 'number' : b === 'bool' ? 'boolean' : /^jsonb?$/.test(b) ? 'Json' : 'string';
  return arr ? `${t}[]` : t; };
const line = (x, mode) => { const opt = mode === 'Update' || (mode === 'Insert' && (x.nul || x.def)); return `          ${x.n}${opt ? '?' : ''}: ${base(x.u)}${x.nul ? ' | null' : ''}`; };
const rel = (f) => `          {\n            foreignKeyName: "${f.conname}"\n            columns: [${f.c.map((x) => `"${x}"`).join(', ')}]\n            isOneToOne: false\n            referencedRelation: "${f.rt}"\n            referencedColumns: [${f.rc.map((x) => `"${x}"`).join(', ')}]\n          },`;
const byTable = Map.groupBy(cols, (x) => x.t);
let added = [];
for (const [t, list] of byTable) {
  const at = src.indexOf(`\n      ${t}: {\n        Row: {`);
  if (at < 0) {
    const block = ['Row', 'Insert', 'Update'].map((m) => `        ${m}: {\n${list.map((x) => line(x, m)).join('\n')}\n        }`).join('\n');
    const rels = fks.filter((f) => f.t === t).map(rel).join('\n');
    const pos = src.indexOf('\n    Views: {'); const end = src.lastIndexOf('\n    }', pos);
    src = src.slice(0, end) + `\n      ${t}: {\n${block}\n        Relationships: [${rels ? `\n${rels}\n        ` : ''}]\n      }` + src.slice(end);
    added.push(t); continue;
  }
  for (const m of ['Update', 'Insert', 'Row']) {
    const s = src.indexOf(`        ${m}: {`, at), e = src.indexOf('\n        }', s);
    const body = src.slice(s, e); const miss = list.filter((x) => !new RegExp(`\\n          ${x.n}\\??:`).test(body));
    if (miss.length) { src = src.slice(0, e) + '\n' + miss.map((x) => line(x, m)).join('\n') + src.slice(e); if (m === 'Row') added.push(...miss.map((x) => `${t}.${x.n}`)); }
  }
  const rs = src.indexOf('        Relationships: [', at); const re = src.indexOf(']\n      }', rs);
  const missing = fks.filter((f) => f.t === t && !src.slice(rs, re).includes(`"${f.conname}"`));
  if (missing.length) src = src.slice(0, re) + (src.slice(rs, re).endsWith('[') ? '\n' : '  ') + missing.map(rel).join('\n') + '\n        ' + src.slice(re);
}
const ur = enums.find((e) => e.n === 'user_role').v;
if (!src.includes('"helpdesk"')) { src = src.replace(/(user_role:\s*\n\s*\| "super_admin"[\s\S]*?\| "applicant")/, `$1\n        | "helpdesk"`).replace(/(user_role: \[[\s\S]*?"applicant",?)/, `$1\n        "helpdesk",`); }
fs.writeFileSync(FILE, src);
console.log('added', added.length ? added.join(', ') : 'nothing', '| roles', ur.length);
