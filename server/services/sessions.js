'use strict';
// Session store behind one interface. SESSION_STORE=db (default, survives restarts) | memory.
// To move sessions to Redis later, implement create/get/destroy/destroyForUser here. Nothing else changes.
const { randomToken, sha256 } = require('../util/crypto');

function create(config, repos) {
  const ttl = config.authLimits.sessionTtlMs;
  const mem = new Map();
  const dbStore = {
    async create(userId, meta, ttlMs = ttl) { const token = randomToken(32); const id = sha256(token); await repos.sessions.create({ id, userId, expiresAt: new Date(Date.now() + ttlMs).toISOString(), ...meta }); return { token, id }; },
    async get(token) { const s = await repos.sessions.get(sha256(token)); if (!s) return null; if (new Date(s.expires_at) < new Date()) { await repos.sessions.delete(s.id); return null; } return { id: s.id, userId: s.user_id }; },
    destroy: (token) => repos.sessions.delete(sha256(token)),
    destroyForUser: (userId, exceptId) => repos.sessions.deleteForUser(userId, exceptId),
    count: (userId) => repos.sessions.countForUser(userId),
  };
  const memStore = {
    async create(userId, meta, ttlMs = ttl) { const token = randomToken(32); const id = sha256(token); mem.set(id, { userId, exp: Date.now() + ttlMs }); return { token, id }; },
    async get(token) { const id = sha256(token); const s = mem.get(id); if (!s) return null; if (s.exp < Date.now()) { mem.delete(id); return null; } return { id, userId: s.userId }; },
    async destroy(token) { mem.delete(sha256(token)); },
    async destroyForUser(userId, exceptId) { for (const [id, s] of mem) if (s.userId === userId && id !== exceptId) mem.delete(id); },
    async count(userId) { let n = 0; for (const s of mem.values()) if (s.userId === userId) n++; return n; },
  };
  const store = config.stores.session === 'memory' ? memStore : dbStore;
  store.kind = config.stores.session === 'memory' ? 'memory' : 'db';
  return store;
}
module.exports = { create };
