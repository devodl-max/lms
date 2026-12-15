// Finds PL/pgSQL functions whose local variables share a name with a column of a table they query —
// the "column reference is ambiguous" bug class that silently broke dropout_risk() and grade_quiz_attempt().
//   node scripts/plpgsql-lint.mjs   (exit 1 when suspects are found)
import pg from "pg";
import { config } from "dotenv";
config({ path: new URL("../.env", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1") });

const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
const fns = (await c.query(`select n.nspname schema, p.proname name, p.prosrc src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  join pg_language l on l.oid = p.prolang where l.lanname = 'plpgsql' and n.nspname in ('public', 'lms')`)).rows;
const cols = (await c.query(`select table_name t, column_name c from information_schema.columns where table_schema = 'public'`)).rows;
const byTable = new Map();
for (const r of cols) (byTable.get(r.t) ?? byTable.set(r.t, new Set()).get(r.t)).add(r.c);

// Reviewed and safe: the names appear only as INTO targets, in INSERT ... VALUES, or as ON CONFLICT SET targets
// (no column in scope); verified by executing the functions (Stage 13 review).
const ALLOW = new Set(["public.process_results:backlogs", "public.process_results:outcome", "public.chapter_unlocked:passed"]);
const suspects = [];
for (const f of fns) {
  const decl = /declare([\s\S]*?)begin/i.exec(f.src)?.[1] ?? "";
  const vars = [...decl.matchAll(/(?:^|;)\s*([a-z_][a-z0-9_]*)\s+(?!record\b)[a-z]/gi)].map((m) => m[1].toLowerCase());
  const tables = new Set([...f.src.matchAll(/(?:from|join|update|into)\s+(?:public\.)?([a-z_][a-z0-9_]*)/gi)].map((m) => m[1].toLowerCase()).filter((t) => byTable.has(t)));
  for (const v of vars) {
    const clash = [...tables].filter((t) => byTable.get(t).has(v));
    if (!clash.length) continue;
    // Only report when the bare name appears inside an SQL statement (not just in assignments).
    const sqlUse = new RegExp(`(select|where|set|and|or|,|\\()[^;]*\\b${v}\\b[^;]*(from|where|;)`, "i").test(f.src);
    if (sqlUse && !ALLOW.has(`${f.schema}.${f.name}:${v}`)) suspects.push(`${f.schema}.${f.name}: variable "${v}" also a column of ${clash.join(", ")}`);
  }
}
await c.end();
console.log(suspects.length ? suspects.join("\n") : "no suspects");
process.exit(suspects.length ? 1 : 0);
