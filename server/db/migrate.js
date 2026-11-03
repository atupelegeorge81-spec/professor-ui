'use strict';
// Versioned SQL migrations: server/db/migrations/NNN_name.sql, applied once, in order.
// Same files run on SQLite and PostgreSQL (portable SQL). Usage: npm run migrate [-- --status]
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, 'migrations');

async function migrate(db, { log = () => {} } = {}) {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set((await db.all('SELECT version FROM schema_migrations')).map((r) => r.version));
  const files = fs.readdirSync(DIR).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  const applied = [];
  for (const f of files) {
    const version = f.replace(/\.sql$/, '');
    if (done.has(version)) continue;
    const sql = fs.readFileSync(path.join(DIR, f), 'utf8');
    await db.tx(async (t) => {
      await t.exec(sql);
      await t.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [version, new Date().toISOString()]);
    });
    log(`applied ${version}`);
    applied.push(version);
  }
  return { applied, total: files.length };
}

async function status(db) {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set((await db.all('SELECT version FROM schema_migrations')).map((r) => r.version));
  return fs.readdirSync(DIR).filter((f) => /\.sql$/.test(f)).sort().map((f) => ({ version: f.replace(/\.sql$/, ''), applied: done.has(f.replace(/\.sql$/, '')) }));
}

module.exports = { migrate, status };

if (require.main === module) {
  (async () => {
    const config = require('../config').build();
    const db = require('./index').create(config);
    try {
      if (process.argv.includes('--status')) {
        for (const m of await status(db)) console.log(`${m.applied ? '[x]' : '[ ]'} ${m.version}`);
      } else {
        const r = await migrate(db, { log: (m) => console.log(m) });
        console.log(r.applied.length ? `Done. ${r.applied.length} migration(s) applied.` : 'Database is up to date.');
      }
    } catch (e) { console.error('Migration failed:', e.message); process.exitCode = 1; } finally { await db.close(); }
  })();
}
