'use strict';
const { uuid } = require('../util/crypto');
const { now, flag, setClause } = require('./util');
const { isPublicDemo } = require('../util/demo');

const ALLOWED = ['name', 'email', 'password_hash', 'role', 'email_verified', 'google_id', 'firebase_uid', 'status', 'last_login_at'];
const pub = (r) => r && ({ id: r.id, email: r.email, name: r.name, role: r.role, emailVerified: !!r.email_verified, hasPassword: !!r.password_hash, googleLinked: !!r.google_id, firebase: !!r.firebase_uid, status: r.status, isDemo: !!r.is_demo, readOnlyDemo: isPublicDemo(r), createdAt: r.created_at, lastLoginAt: r.last_login_at });

module.exports = (db) => ({
  pub,
  async create({ email, name, passwordHash = null, role = 'member', emailVerified = false, googleId = null, firebaseUid = null, isDemo = false, createdAt }) {
    const t = createdAt || now();
    const id = uuid();
    await db.run('INSERT INTO users (id,email,name,password_hash,role,email_verified,google_id,firebase_uid,status,is_demo,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [id, email.toLowerCase(), name, passwordHash, role, flag(emailVerified), googleId, firebaseUid, 'active', flag(isDemo), t, t]);
    return this.byId(id);
  },
  byId: (id) => db.get('SELECT * FROM users WHERE id = ?', [id]),
  byEmail: (email) => db.get('SELECT * FROM users WHERE email = ?', [String(email).toLowerCase()]),
  byGoogleId: (gid) => db.get('SELECT * FROM users WHERE google_id = ?', [gid]),
  byFirebaseUid: (uid) => db.get('SELECT * FROM users WHERE firebase_uid = ?', [uid]),
  async update(id, patch) {
    const s = setClause({ ...patch }, ALLOWED);
    if (!s) return this.byId(id);
    await db.run(`UPDATE users SET ${s.sql}, updated_at = ? WHERE id = ?`, [...s.params, now(), id]);
    return this.byId(id);
  },
  async list({ q = '', status = '', excludeEmail = '', limit = 50, offset = 0 } = {}) {
    const w = []; const p = [];
    if (excludeEmail) { w.push('u.email <> ?'); p.push(excludeEmail.toLowerCase()); }
    if (q) { w.push('(LOWER(u.email) LIKE ? OR LOWER(u.name) LIKE ?)'); p.push(`%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`); }
    if (status) { w.push('u.status = ?'); p.push(status); }
    const where = w.length ? `WHERE ${w.join(' AND ')}` : '';
    const total = Number((await db.get(`SELECT COUNT(*) AS n FROM users u ${where}`, p)).n);
    const rows = await db.all(`SELECT u.*,
      (SELECT COUNT(*) FROM downloads d WHERE d.user_id = u.id) AS download_count,
      (SELECT COALESCE(SUM(o.amount),0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') AS spent,
      (SELECT COUNT(*) FROM entitlements e WHERE e.user_id = u.id AND e.revoked_at IS NULL) AS owned
      FROM users u ${where} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`, [...p, limit, offset]);
    return { total, rows };
  },
  async counts({ excludeEmail = '' } = {}) {
    const r = await db.get(`SELECT COUNT(*) AS total, COALESCE(SUM(email_verified),0) AS verified FROM users${excludeEmail ? ' WHERE email <> ?' : ''}`, excludeEmail ? [excludeEmail.toLowerCase()] : []);
    return { total: Number(r.total), verified: Number(r.verified) };
  },
  delete: (id) => db.run('DELETE FROM users WHERE id = ?', [id]),
  deleteDemo: () => db.run('DELETE FROM users WHERE is_demo = 1'),
  async hasAdmin() { return !!(await db.get("SELECT 1 AS x FROM users WHERE role = 'admin' LIMIT 1")); },
});
