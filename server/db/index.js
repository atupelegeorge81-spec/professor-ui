'use strict';
// Database adapter factory. Chosen by DATABASE_URL:
//   sqlite:./data/app.db   -> node:sqlite (built in, used now)
//   postgres://...         -> `pg` package (npm i pg), same SQL, same repositories
// Adapter contract (all async): all(sql, params) get(sql, params) run(sql, params) exec(script) tx(fn) ping() close()
// SQL uses `?` placeholders and a portable subset (TEXT ids, TEXT ISO timestamps, INTEGER flags).

function create(config) {
  const url = config.db.url;
  if (/^sqlite:/i.test(url) || url === ':memory:') return require('./sqlite').create(url, config);
  if (/^postgres(ql)?:/i.test(url)) return require('./postgres').create(url, config);
  throw new Error(`Unsupported DATABASE_URL "${url.replace(/:\/\/.*@/, '://***@')}". Use sqlite:... or postgres://...`);
}

module.exports = { create };
