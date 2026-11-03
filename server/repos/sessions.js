'use strict';
const { now } = require('./util');
module.exports = (db) => ({
  create: ({ id, userId, expiresAt, ip, userAgent }) => db.run('INSERT INTO sessions (id,user_id,created_at,expires_at,ip,user_agent) VALUES (?,?,?,?,?,?)', [id, userId, now(), expiresAt, ip || null, (userAgent || '').slice(0, 200)]),
  get: (id) => db.get('SELECT * FROM sessions WHERE id = ?', [id]),
  delete: (id) => db.run('DELETE FROM sessions WHERE id = ?', [id]),
  deleteForUser: (userId, exceptId = null) => (exceptId
    ? db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', [userId, exceptId])
    : db.run('DELETE FROM sessions WHERE user_id = ?', [userId])),
  purgeExpired: () => db.run('DELETE FROM sessions WHERE expires_at < ?', [now()]),
  purgeExpiredForUser: (userId) => db.run('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?', [userId, now()]),
  countForUser: async (userId) => Number((await db.get('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', [userId])).n),
});
