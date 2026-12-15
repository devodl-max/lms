// Postgres helpers for the seed: single pg client, batched parametrised inserts, tiny SQL utilities.
import pg from 'pg';

const MAX_PARAMS = 60000; // Postgres hard limit is 65535 bind params per statement

export function makeClient(url) {
  const local = url.includes('localhost') || url.includes('127.0.0.1');
  return new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
}

/** JSON column value — node-pg turns arrays into Postgres arrays, so jsonb must always be pre-stringified. */
export const j = (v) => (v === undefined || v === null ? null : JSON.stringify(v));

/**
 * Batched multi-row INSERT. `rows` is an array of objects; `cols` the column list (in order).
 * Options: onConflict (raw SQL fragment after ON CONFLICT), returning (array of columns).
 * Returns the concatenated RETURNING rows (in input order when onConflict does not drop rows).
 */
export async function insertMany(client, table, cols, rows, opts = {}) {
  if (!rows.length) return [];
  const out = [];
  const perRow = cols.length;
  const chunk = Math.max(1, Math.floor(MAX_PARAMS / perRow));
  const colSql = cols.map((c) => `"${c}"`).join(', ');
  const ret = opts.returning?.length ? ` returning ${opts.returning.map((c) => `"${c}"`).join(', ')}` : '';
  const conflict = opts.onConflict ? ` on conflict ${opts.onConflict}` : '';
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params = [];
    const values = part
      .map((r) => '(' + cols.map((c) => {
        params.push(r[c] === undefined ? null : r[c]);
        return `$${params.length}`;
      }).join(', ') + ')')
      .join(',\n');
    const sql = `insert into public."${table}" (${colSql}) values\n${values}${conflict}${ret}`;
    const res = await client.query(sql, params);
    if (ret) out.push(...res.rows);
  }
  return out;
}

export async function one(client, sql, params = []) {
  const r = await client.query(sql, params);
  return r.rows[0];
}

export async function rows(client, sql, params = []) {
  const r = await client.query(sql, params);
  return r.rows;
}

/** Quote a literal for building multi-statement scripts (uuids / short strings only). */
export const lit = (s) => (s === null || s === undefined ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
