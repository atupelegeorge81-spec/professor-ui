'use strict';
// PostgreSQL adapter. Requires the `pg` package:  npm i pg
// Same contract as the SQLite adapter, same SQL. NOT exercised in the build sandbox (no registry access,
// no server). The repository test-suite runs against it automatically when TEST_DATABASE_URL is set.

function toPg(sql) { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); }

function create(url) {
  let pg;
  try { pg = require('pg'); } catch {
    throw new Error('DATABASE_URL points to PostgreSQL but the "pg" package is not installed. Run: npm i pg');
  }
  // Keep certificate verification enabled for managed PostgreSQL connections.
  const pool = new pg.Pool({ connectionString: url, max: 10, ssl: /sslmode=require/.test(url) ? { rejectUnauthorized: true } : undefined });
  const clean = (p = []) => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
  const wrap = (q) => ({
    dialect: 'postgres',
    async all(sql, p) { return (await q.query(toPg(sql), clean(p))).rows; },
    async get(sql, p) { return (await q.query(toPg(sql), clean(p))).rows[0]; },
    async run(sql, p) { const r = await q.query(toPg(sql), clean(p)); return { changes: r.rowCount }; },
    async exec(script) { await q.query(script); },
  });
  const api = {
    ...wrap(pool),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const t = wrap(client); t.tx = (f) => f(t);
        const out = await fn(t);
        await client.query('COMMIT');
        return out;
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    },
    async ping() { await pool.query('SELECT 1'); return true; },
    async close() { await pool.end(); },
  };
  return api;
}

module.exports = { create };
