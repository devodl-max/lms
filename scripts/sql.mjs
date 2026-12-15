// Dev aid: run one SQL statement against DATABASE_URL and print rows as JSON.
//   node scripts/sql.mjs "select 1"
import pg from "pg";
import { config } from "dotenv";
config({ path: new URL("../.env", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1") });
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
try { const r = await c.query(process.argv[2]); console.log(JSON.stringify(r.rows, null, 1)); } finally { await c.end(); }
