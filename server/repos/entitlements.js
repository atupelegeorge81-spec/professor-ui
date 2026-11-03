'use strict';
const { uuid } = require('../util/crypto');
const { now, flag } = require('./util');

module.exports = (db) => ({
  /** Grant (or re-activate) access. Returns {created, reactivated}. */
  async grant({ userId, assetId, source, orderId = null, isDemo = false, createdAt }) {
    const ex = await db.get('SELECT * FROM entitlements WHERE user_id = ? AND asset_id = ?', [userId, assetId]);
    if (!ex) {
      await db.run('INSERT INTO entitlements (id,user_id,asset_id,source,order_id,is_demo,created_at) VALUES (?,?,?,?,?,?,?)', [uuid(), userId, assetId, source, orderId, flag(isDemo), createdAt || now()]);
      return { created: true, reactivated: false };
    }
    if (ex.revoked_at) {
      await db.run('UPDATE entitlements SET revoked_at = NULL, source = ?, order_id = ?, created_at = ? WHERE id = ?', [source, orderId, now(), ex.id]);
      return { created: false, reactivated: true };
    }
    return { created: false, reactivated: false };
  },
  async has(userId, assetId) {
    return !!(await db.get('SELECT 1 AS x FROM entitlements WHERE user_id = ? AND asset_id = ? AND revoked_at IS NULL', [userId, assetId]));
  },
  async get(userId, assetId) { return db.get('SELECT * FROM entitlements WHERE user_id = ? AND asset_id = ?', [userId, assetId]); },
  revoke: async (userId, assetId) => (await db.run('UPDATE entitlements SET revoked_at = ? WHERE user_id = ? AND asset_id = ? AND revoked_at IS NULL', [now(), userId, assetId])).changes > 0,
  revokeByOrder: (orderId) => db.run('UPDATE entitlements SET revoked_at = ? WHERE order_id = ? AND revoked_at IS NULL', [now(), orderId]),
  async idsForUser(userId) { return (await db.all('SELECT asset_id FROM entitlements WHERE user_id = ? AND revoked_at IS NULL', [userId])).map((r) => r.asset_id); },
  async forUser(userId) {
    return (await db.all('SELECT e.id, e.asset_id, e.source, e.order_id, e.created_at FROM entitlements e WHERE e.user_id = ? AND e.revoked_at IS NULL ORDER BY e.created_at DESC', [userId]))
      .map((r) => ({ id: r.id, assetId: r.asset_id, source: r.source, orderId: r.order_id, createdAt: r.created_at }));
  },
  async forAsset(assetId) {
    return (await db.all(`SELECT e.id, e.user_id, e.source, e.created_at, u.email, u.name FROM entitlements e JOIN users u ON u.id = e.user_id
      WHERE e.asset_id = ? AND e.revoked_at IS NULL ORDER BY e.created_at DESC`, [assetId])).map((r) => ({ id: r.id, userId: r.user_id, source: r.source, createdAt: r.created_at, email: r.email, name: r.name }));
  },
  async freeGets() { return Number((await db.get("SELECT COUNT(*) AS n FROM entitlements WHERE source = 'free'")).n); },
  deleteDemo: () => db.run('DELETE FROM entitlements WHERE is_demo = 1'),
});
