'use strict';
const fs = require('node:fs');
const path = require('node:path');

// node:sqlite prints an ExperimentalWarning on Node 22; keep the console clean but let other warnings through.
const origEmit = process.emitWarning;
process.emitWarning = function (w, ...rest) {
  const msg = typeof w === 'string' ? w : (w && w.message) || '';
  if (/SQLite is an experimental feature/i.test(msg)) return;
  return origEmit.call(process, w, ...rest);
};

function create(url, config) {
  const { DatabaseSync } = require('node:sqlite');
  let file = url === ':memory:' ? ':memory:' : url.replace(/^sqlite:(\/\/)?/i, '');
  if (file === ':memory:' || file === 'memory') file = ':memory:';
  else {
    file = path.isAbsolute(file) ? file : path.resolve(config.root, file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');

  const clean = (p = []) => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
  const plain = (r) => (r ? { ...r } : undefined);

  // One connection: serialise transactions so statements from other requests never land inside one.
  let chain = Promise.resolve();
  const exec = {
    async all(sql, p) { return db.prepare(sql).all(...clean(p)).map(plain); },
    async get(sql, p) { return plain(db.prepare(sql).get(...clean(p))); },
    async run(sql, p) { const r = db.prepare(sql).run(...clean(p)); return { changes: Number(r.changes) }; },
    async exec(script) { db.exec(script); },
  };
  const api = {
    dialect: 'sqlite',
    file,
    ...exec,
    all(sql, p) { return chain.then(() => exec.all(sql, p)); },
    get(sql, p) { return chain.then(() => exec.get(sql, p)); },
    run(sql, p) { return chain.then(() => exec.run(sql, p)); },
    exec(script) { return chain.then(() => exec.exec(script)); },
    tx(fn) {
      const next = chain.then(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const out = await fn({ dialect: 'sqlite', ...exec, tx: (f) => f({ dialect: 'sqlite', ...exec }) });
          db.exec('COMMIT');
          return out;
        } catch (e) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } throw e; }
      });
      chain = next.catch(() => {});
      return next;
    },
    async ping() { await this.get('SELECT 1 AS ok'); return true; },
    async close() { await chain; db.close(); },
  };
  return api;
}

module.exports = { create };
