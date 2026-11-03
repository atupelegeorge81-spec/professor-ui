'use strict';
const { uuid } = require('../util/crypto');
const { now, flag } = require('./util');
const map = (r) => r && ({ id: r.id, assetId: r.asset_id, userId: r.user_id, author: r.author_name, rating: Number(r.rating), body: r.body, status: r.status, isDemo: !!r.is_demo, createdAt: r.created_at, updatedAt: r.updated_at, assetTitle: r.asset_title, assetSlug: r.asset_slug });

module.exports = (db) => ({
  map,
  async upsert({ assetId, userId, authorName, rating, body, status = 'published', isDemo = false, createdAt }) {
    const ex = await db.get('SELECT id FROM reviews WHERE asset_id = ? AND user_id = ?', [assetId, userId]);
    const t = now();
    if (ex) {
      await db.run('UPDATE reviews SET rating = ?, body = ?, status = ?, author_name = ?, updated_at = ? WHERE id = ?', [rating, body, status, authorName, t, ex.id]);
      return this.byId(ex.id);
    }
    const id = uuid();
    await db.run('INSERT INTO reviews (id,asset_id,user_id,author_name,rating,body,status,is_demo,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [id, assetId, userId, authorName, rating, body, status, flag(isDemo), createdAt || t, t]);
    return this.byId(id);
  },
  byId: async (id) => map(await db.get('SELECT r.*, a.title AS asset_title, a.slug AS asset_slug FROM reviews r JOIN assets a ON a.id = r.asset_id WHERE r.id = ?', [id])),
  forUserAsset: async (userId, assetId) => map(await db.get('SELECT r.*, a.title AS asset_title, a.slug AS asset_slug FROM reviews r JOIN assets a ON a.id = r.asset_id WHERE r.user_id = ? AND r.asset_id = ?', [userId, assetId])),
  listForAsset: async (assetId) => (await db.all("SELECT r.*, a.title AS asset_title, a.slug AS asset_slug FROM reviews r JOIN assets a ON a.id = r.asset_id WHERE r.asset_id = ? AND r.status = 'published' ORDER BY r.created_at DESC", [assetId])).map(map),
  async list({ status = '', limit = 50, offset = 0 } = {}) {
    const where = status ? 'WHERE r.status = ?' : ''; const p = status ? [status] : [];
    const total = Number((await db.get(`SELECT COUNT(*) AS n FROM reviews r ${where}`, p)).n);
    const rows = (await db.all(`SELECT r.*, a.title AS asset_title, a.slug AS asset_slug FROM reviews r JOIN assets a ON a.id = r.asset_id ${where} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`, [...p, limit, offset])).map(map);
    return { total, rows };
  },
  setStatus: (id, status) => db.run('UPDATE reviews SET status = ?, updated_at = ? WHERE id = ?', [status, now(), id]),
  delete: (id) => db.run('DELETE FROM reviews WHERE id = ?', [id]),
  deleteDemo: () => db.run('DELETE FROM reviews WHERE is_demo = 1'),
});
