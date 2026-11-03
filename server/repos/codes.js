'use strict';
const { uuid } = require('../util/crypto');
const { now } = require('./util');
module.exports = (db) => ({
  async create({ userId, purpose, codeHash, expiresAt }) {
    const id = uuid();
    await db.run('INSERT INTO codes (id,user_id,purpose,code_hash,attempts,expires_at,created_at) VALUES (?,?,?,?,0,?,?)', [id, userId, purpose, codeHash, expiresAt, now()]);
    return id;
  },
  remove: (id) => db.run('DELETE FROM codes WHERE id = ?', [id]),
  latest: (userId, purpose) => db.get('SELECT * FROM codes WHERE user_id = ? AND purpose = ? ORDER BY created_at DESC, id DESC LIMIT 1', [userId, purpose]),
  addAttempt: (id) => db.run('UPDATE codes SET attempts = attempts + 1 WHERE id = ?', [id]),
  consume: (id) => db.run('UPDATE codes SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL', [now(), id]),
  invalidateAll: (userId, purpose) => db.run('UPDATE codes SET consumed_at = ? WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL', [now(), userId, purpose]),
  setResetToken: (id, hash, expiresAt) => db.run('UPDATE codes SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?', [hash, expiresAt, id]),
  byResetTokenHash: (hash) => db.get('SELECT * FROM codes WHERE reset_token_hash = ?', [hash]),
  clearResetToken: (id) => db.run('UPDATE codes SET reset_token_hash = NULL, consumed_at = COALESCE(consumed_at, ?) WHERE id = ?', [now(), id]),
});
