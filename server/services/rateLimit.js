'use strict';
// Fixed-window rate limiter. RATE_LIMIT_STORE=memory (default) | db. A Redis store would implement hit(key, windowMs).
const { tooMany } = require('../util/errors');

function create(config, repos) {
  const mem = new Map();
  const memStore = {
    kind: 'memory',
    async hit(key, windowMs) {
      const t = Date.now(); let e = mem.get(key);
      if (!e || e.resetAt <= t) { e = { count: 0, resetAt: t + windowMs }; mem.set(key, e); }
      e.count++;
      if (mem.size > 20000) for (const [k, v] of mem) if (v.resetAt <= t) mem.delete(k);
      return { count: e.count, resetAt: e.resetAt };
    },
    async clear() { mem.clear(); },
  };
  const dbStore = { kind: 'db', hit: (k, w) => repos.rateLimits.hit(k, w), clear: () => repos.rateLimits.clear() };
  const store = config.stores.rateLimit === 'db' ? dbStore : memStore;
  const scale = config.rateScale || 1;

  /** limiter(name, max, windowMs, keyFn(ctx)) -> middleware */
  const limiter = (name, max, windowMs, keyFn) => async (ctx, next) => {
    const k = `${name}:${keyFn ? keyFn(ctx) : ctx.ip}`;
    const r = await store.hit(k, windowMs);
    if (r.count > max * scale) {
      const retry = Math.max(1, Math.ceil((r.resetAt - Date.now()) / 1000));
      ctx.res.setHeader('Retry-After', retry);
      throw tooMany(`Too many tries. Please wait ${retry < 90 ? retry + ' seconds' : Math.ceil(retry / 60) + ' minutes'} and try again.`, retry);
    }
    return next();
  };
  return { store, limiter, hit: (k, w) => store.hit(k, w) };
}
module.exports = { create };
