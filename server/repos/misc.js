'use strict';
const { uuid } = require('../util/crypto');
const { now, flag } = require('./util');

const saves = (db) => ({
  add: (userId, assetId) => db.run('INSERT INTO saves (user_id,asset_id,created_at) VALUES (?,?,?) ON CONFLICT (user_id, asset_id) DO NOTHING', [userId, assetId, now()]),
  remove: (userId, assetId) => db.run('DELETE FROM saves WHERE user_id = ? AND asset_id = ?', [userId, assetId]),
  has: async (userId, assetId) => !!(await db.get('SELECT 1 AS x FROM saves WHERE user_id = ? AND asset_id = ?', [userId, assetId])),
  idsForUser: async (userId) => (await db.all('SELECT asset_id FROM saves WHERE user_id = ? ORDER BY created_at DESC', [userId])).map((r) => r.asset_id),
});

const downloads = (db) => ({
  record: ({ userId, assetId, ip, isDemo = false, createdAt }) => db.run('INSERT INTO downloads (id,user_id,asset_id,ip,is_demo,created_at) VALUES (?,?,?,?,?,?)', [uuid(), userId, assetId, ip || null, flag(isDemo), createdAt || now()]),
  total: async () => Number((await db.get('SELECT COUNT(*) AS n FROM downloads')).n),
  async freeTotal() { return Number((await db.get('SELECT COUNT(*) AS n FROM downloads d JOIN assets a ON a.id = d.asset_id WHERE a.is_free = 1')).n); },
  countForAsset: async (assetId) => Number((await db.get('SELECT COUNT(*) AS n FROM downloads WHERE asset_id = ?', [assetId])).n),
  deleteDemo: () => db.run('DELETE FROM downloads WHERE is_demo = 1'),
});

const settings = (db) => ({
  async get(key, fallback = null) { const r = await db.get('SELECT value FROM settings WHERE key = ?', [key]); return r ? r.value : fallback; },
  async set(key, value) {
    await db.run('INSERT INTO settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [key, String(value), now()]);
  },
  async all() { const o = {}; (await db.all('SELECT key, value FROM settings')).forEach((r) => { o[r.key] = r.value; }); return o; },
  delete: (key) => db.run('DELETE FROM settings WHERE key = ?', [key]),
});

const paymentEvents = (db) => ({
  /** true when this event id is new (and is now recorded); false when it was already processed. */
  async record(id, type, orderId) {
    const r = await db.run('INSERT INTO payment_events (id,type,order_id,created_at) VALUES (?,?,?,?) ON CONFLICT (id) DO NOTHING', [id, type, orderId || null, now()]);
    return r.changes > 0;
  },
  forget: (id) => db.run('DELETE FROM payment_events WHERE id = ?', [id]),
});

const rateLimits = (db) => ({
  async hit(key, windowMs) {
    const t = Date.now();
    await db.run(`INSERT INTO rate_limits (key,count,reset_at) VALUES (?,1,?)
      ON CONFLICT (key) DO UPDATE SET count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
      reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END`, [key, t + windowMs, t, t, t + windowMs]);
    const r = await db.get('SELECT count, reset_at FROM rate_limits WHERE key = ?', [key]);
    return { count: Number(r.count), resetAt: Number(r.reset_at) };
  },
  purge: () => db.run('DELETE FROM rate_limits WHERE reset_at <= ?', [Date.now()]),
  clear: () => db.run('DELETE FROM rate_limits'),
});

const mailbox = (db) => ({
  add: ({ to, subject, html, text }) => db.run('INSERT INTO dev_mailbox (id,to_email,subject,html,text,created_at) VALUES (?,?,?,?,?,?)', [uuid(), to, subject, html, text, now()]),
  list: async (limit = 50) => (await db.all('SELECT * FROM dev_mailbox ORDER BY created_at DESC, id DESC LIMIT ?', [limit])).map((r) => ({ id: r.id, to: r.to_email, subject: r.subject, html: r.html, text: r.text, createdAt: r.created_at })),
  get: async (id) => { const r = await db.get('SELECT * FROM dev_mailbox WHERE id = ?', [id]); return r && { id: r.id, to: r.to_email, subject: r.subject, html: r.html, text: r.text, createdAt: r.created_at }; },
  clear: () => db.run('DELETE FROM dev_mailbox'),
});

module.exports = { saves, downloads, settings, paymentEvents, rateLimits, mailbox };
