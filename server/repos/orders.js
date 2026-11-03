'use strict';
const { uuid, randomToken } = require('../util/crypto');
const { now, flag, setClause } = require('./util');

const ALLOWED = ['status', 'provider_ref', 'card_brand', 'card_last4', 'failure_reason', 'paid_at', 'refunded_at', 'user_id'];
const map = (r) => r && ({
  id: r.id, number: r.number, userId: r.user_id, customerEmail: r.customer_email, customerName: r.customer_name, assetId: r.asset_id,
  assetTitle: r.asset_title, amount: Number(r.amount), currency: r.currency, status: r.status, provider: r.provider, providerRef: r.provider_ref,
  cardBrand: r.card_brand, cardLast4: r.card_last4, failureReason: r.failure_reason, isDemo: !!r.is_demo,
  createdAt: r.created_at, paidAt: r.paid_at, refundedAt: r.refunded_at, assetSlug: r.asset_slug,
});
const number = () => 'PU-' + randomToken(5).replace(/[^A-Za-z0-9]/g, 'X').slice(0, 6).toUpperCase();
const SEL = 'SELECT o.*, a.slug AS asset_slug FROM orders o LEFT JOIN assets a ON a.id = o.asset_id';

module.exports = (db) => ({
  map,
  async create(d) {
    const id = uuid(); const t = d.createdAt || now();
    await db.run(`INSERT INTO orders (id,number,user_id,customer_email,customer_name,asset_id,asset_title,amount,currency,status,provider,provider_ref,card_brand,card_last4,failure_reason,is_demo,created_at,paid_at,refunded_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, d.number || number(), d.userId, d.customerEmail, d.customerName, d.assetId, d.assetTitle, d.amount, d.currency, d.status || 'pending', d.provider,
      d.providerRef || null, d.cardBrand || null, d.cardLast4 || null, d.failureReason || null, flag(d.isDemo), t, d.paidAt || null, d.refundedAt || null]);
    return this.byId(id);
  },
  byId: async (id) => map(await db.get(`${SEL} WHERE o.id = ?`, [id])),
  byNumber: async (n) => map(await db.get(`${SEL} WHERE o.number = ?`, [n])),
  byProviderRef: async (ref) => map(await db.get(`${SEL} WHERE o.provider_ref = ?`, [ref])),
  async update(id, patch) {
    const s = setClause(patch, ALLOWED);
    if (s) await db.run(`UPDATE orders SET ${s.sql} WHERE id = ?`, [...s.params, id]);
    return this.byId(id);
  },
  /** Atomic compare-and-set so a webhook retry cannot flip an order twice. */
  async transition(id, from, patch) {
    const s = setClause(patch, ALLOWED);
    const r = await db.run(`UPDATE orders SET ${s.sql} WHERE id = ? AND status IN (${from.map(() => '?').join(',')})`, [...s.params, id, ...from]);
    return r.changes > 0;
  },
  listForUser: async (userId) => (await db.all(`${SEL} WHERE o.user_id = ? ORDER BY o.created_at DESC`, [userId])).map(map),
  async list({ status = '', q = '', limit = 50, offset = 0 } = {}) {
    const w = []; const p = [];
    if (status) { w.push('o.status = ?'); p.push(status); }
    if (q) { const l = `%${q.toLowerCase()}%`; w.push('(LOWER(o.number) LIKE ? OR LOWER(o.customer_email) LIKE ? OR LOWER(o.asset_title) LIKE ? OR LOWER(o.customer_name) LIKE ?)'); p.push(l, l, l, l); }
    const where = w.length ? `WHERE ${w.join(' AND ')}` : '';
    const total = Number((await db.get(`SELECT COUNT(*) AS n FROM orders o ${where}`, p)).n);
    const rows = (await db.all(`${SEL} ${where} ORDER BY o.created_at DESC, o.id ASC LIMIT ? OFFSET ?`, [...p, limit, offset])).map(map);
    return { total, rows };
  },
  async totals() {
    const r = await db.get(`SELECT
      COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END),0) AS revenue,
      COALESCE(SUM(CASE WHEN status = 'refunded' THEN amount ELSE 0 END),0) AS refunded,
      COALESCE(SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END),0) AS paid,
      COALESCE(SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END),0) AS refunded_count,
      COALESCE(SUM(CASE WHEN status IN ('pending','failed') THEN 1 ELSE 0 END),0) AS attention FROM orders`);
    return { revenue: Number(r.revenue), refunded: Number(r.refunded), paid: Number(r.paid), refundedCount: Number(r.refunded_count), attention: Number(r.attention) };
  },
  async revenueByDay(sinceIso) {
    return (await db.all(`SELECT substr(paid_at,1,10) AS day, SUM(amount) AS total, COUNT(*) AS n FROM orders WHERE status = 'paid' AND paid_at >= ? GROUP BY substr(paid_at,1,10) ORDER BY day`, [sinceIso]))
      .map((r) => ({ day: r.day, total: Number(r.total), n: Number(r.n) }));
  },
  async bestSellers(limit = 5) {
    return (await db.all(`SELECT a.id, a.slug, a.title, COUNT(*) AS sales, SUM(o.amount) AS revenue FROM orders o JOIN assets a ON a.id = o.asset_id
      WHERE o.status = 'paid' GROUP BY a.id, a.slug, a.title ORDER BY sales DESC, revenue DESC LIMIT ?`, [limit])).map((r) => ({ id: r.id, slug: r.slug, title: r.title, sales: Number(r.sales), revenue: Number(r.revenue) }));
  },
  async perAsset(assetId) {
    const r = await db.get(`SELECT COALESCE(SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END),0) AS sales, COALESCE(SUM(CASE WHEN status='paid' THEN amount ELSE 0 END),0) AS revenue,
      COALESCE(SUM(CASE WHEN status='refunded' THEN 1 ELSE 0 END),0) AS refunds FROM orders WHERE asset_id = ?`, [assetId]);
    return { sales: Number(r.sales), revenue: Number(r.revenue), refunds: Number(r.refunds) };
  },
  deleteDemo: () => db.run('DELETE FROM orders WHERE is_demo = 1'),
});
