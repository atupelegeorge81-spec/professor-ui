'use strict';
const { bad, notFound } = require('../util/errors');

function create({ config, repos, storage, catalog, db }) {
  const mask = (v) => (v ? `${'•'.repeat(8)}${String(v).slice(-4)}` : '');
  const SECRET_KEYS = ['payment.secretKey', 'payment.webhookSecret'];

  function lastDays(n, rows) {
    const by = Object.fromEntries(rows.map((r) => [r.day, r]));
    const out = []; const d0 = new Date();
    for (let i = n - 1; i >= 0; i--) { const d = new Date(d0.getTime() - i * 86400e3).toISOString().slice(0, 10); out.push({ day: d, total: by[d] ? by[d].total : 0, n: by[d] ? by[d].n : 0 }); }
    return out;
  }

  return {
    async overview() {
      const [users, totals, freeGets, downloads, freeDownloads, best, recent, pub, draft, byDay] = await Promise.all([
        repos.users.counts({ excludeEmail: config.demo.email }), repos.orders.totals(), repos.entitlements.freeGets(), repos.downloads.total(), repos.downloads.freeTotal(), repos.orders.bestSellers(5),
        repos.orders.list({ limit: 6 }), repos.assets.list({ status: 'published', limit: 1 }), repos.assets.list({ status: 'draft', limit: 1 }),
        repos.orders.revenueByDay(new Date(Date.now() - 30 * 86400e3).toISOString()),
      ]);
      const newest = await repos.users.list({ limit: 5, excludeEmail: config.demo.email });
      return {
        kpis: { users: users.total, verifiedUsers: users.verified, paidOrders: totals.paid, revenue: totals.revenue, refunded: totals.refunded, refundedCount: totals.refundedCount, needsAttention: totals.attention, freeGets, downloads, freeDownloads, published: pub.total, drafts: draft.total },
        revenueByDay: lastDays(30, byDay), bestSellers: best,
        recentOrders: recent.rows.map((o) => ({ number: o.number, customer: o.customerName, email: o.customerEmail, asset: o.assetTitle, amount: o.amount, status: o.status, createdAt: o.createdAt })),
        newestUsers: newest.rows.map((u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.created_at, verified: !!u.email_verified })),
        currency: config.store.currency, minorUnits: config.store.minorUnits,
      };
    },

    async assetDetail(id) {
      const a = await repos.assets.byId(id);
      if (!a) throw notFound('That item does not exist.');
      const [stats, owners, code] = await Promise.all([repos.orders.perAsset(id), repos.entitlements.forAsset(id), repos.assets.latestFile(id, 'code')]);
      return { asset: { ...catalog.present(a, { admin: true }), license: a.license, tags: a.tags, techStack: a.techStack }, stats: { ...stats, owners: owners.length, downloads: a.downloads, views: a.views, ratingAvg: a.ratingAvg, ratingCount: a.ratingCount }, owners, pack: (() => { try { return a.packReport ? JSON.parse(a.packReport) : null; } catch { return null; } })(), code: code ? { filename: code.filename, size: code.size, sha256: code.sha256, uploadedAt: code.created_at } : null };
    },

    async settings() {
      const s = await repos.settings.all();
      return {
        store: { name: s['store.name'] || config.store.name, supportEmail: s['store.supportEmail'] || '' },
        reviews: { requireApproval: s['reviews.requireApproval'] === '1' },
        payment: { provider: config.payment.provider, publicKey: s['payment.publicKey'] || '', secretKey: mask(s['payment.secretKey']), webhookSecret: mask(s['payment.webhookSecret']), hasSecretKey: !!s['payment.secretKey'], hasWebhookSecret: !!s['payment.webhookSecret'], webhookUrl: `${config.appUrl}/api/webhooks/payment` },
      };
    },
    async saveSettings(b) {
      const set = async (k, v) => repos.settings.set(k, String(v ?? ''));
      if (b.store) { if (b.store.name !== undefined) { const n = String(b.store.name).trim(); if (n.length < 2 || n.length > 40) throw bad('invalid_name', 'The store name needs 2 to 40 characters.'); await set('store.name', n); } if (b.store.supportEmail !== undefined) { const e = String(b.store.supportEmail).trim(); if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw bad('invalid_email', 'That support email does not look right.'); await set('store.supportEmail', e); } }
      if (b.reviews && b.reviews.requireApproval !== undefined) await set('reviews.requireApproval', b.reviews.requireApproval ? '1' : '0');
      if (b.payment) {
        if (b.payment.publicKey !== undefined) await set('payment.publicKey', String(b.payment.publicKey).trim().slice(0, 200));
        for (const [field, key] of [['secretKey', 'payment.secretKey'], ['webhookSecret', 'payment.webhookSecret']]) {
          const v = b.payment[field];
          if (v === undefined || /^•+/.test(String(v))) continue; // untouched masked value
          if (String(v) === '') await repos.settings.delete(key); else await set(key, String(v).trim().slice(0, 300));
        }
      }
      return this.settings();
    },

    async system(deps) {
      const { mailer, payments, auth, sessions, limiterStore } = deps;
      const dbOk = await db.ping().then(() => true).catch(() => false);
      const mig = await db.get('SELECT COUNT(*) AS n FROM schema_migrations').catch(() => ({ n: 0 }));
      const st = await storage.health().catch((e) => ({ ok: false, driver: storage.driver, detail: e.message }));
      const mail = await mailer.health();
      const pay = await payments.health();
      const url = config.db.url;
      return {
        database: { ok: dbOk, driver: db.dialect, detail: db.dialect === 'sqlite' ? 'Local SQLite file' : url.replace(/\/\/[^@]*@/, '//***@'), migrations: Number(mig.n) },
        storage: { ok: !!st.ok, driver: st.driver, detail: st.driver === 's3' || st.driver === 'postgres' ? st.detail : 'Local folder (private/ for code, public/ for previews)' },
        email: { ok: !!mail.ok, driver: mail.driver, detail: mail.detail, live: mail.driver === 'smtp' },
        payment: { ok: !!pay.ok, driver: pay.driver, detail: pay.detail, live: pay.driver !== 'mock' },
        google: { ok: config.firebase.enabled || auth.googleEnabled(), driver: config.firebase.enabled ? 'firebase' : (auth.googleEnabled() ? 'google' : 'not configured'), detail: config.firebase.enabled ? 'Firebase Authentication with verified ID tokens' : (auth.googleEnabled() ? 'Client ID and secret are set' : 'Add Firebase web config or GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET'), live: config.firebase.enabled || auth.googleEnabled() },
        sessions: { driver: sessions.kind }, rateLimit: { driver: limiterStore.kind },
        environment: config.env, node: process.version, uptimeSeconds: Math.round(process.uptime()),
      };
    },

    /** Deletes everything created by `npm run seed` (marked is_demo) and the files those assets own. */
    async clearDemo() {
      const demo = (await repos.assets.list({ limit: 500 })).rows.filter((a) => a.isDemo);
      for (const a of demo) await catalog.deleteAsset(a.id);
      await repos.downloads.deleteDemo(); await repos.entitlements.deleteDemo(); await repos.reviews.deleteDemo(); await repos.orders.deleteDemo(); await repos.users.deleteDemo();
      return { assets: demo.length };
    },
  };
}
module.exports = { create };
