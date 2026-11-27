'use strict';
const { bad, notFound, forbidden } = require('../util/errors');
const { requireAdmin } = require('../http/middleware');

module.exports = function register(r, d) {
  const { config, repos, services: { catalog, commerce, admin, cover }, sessions } = d;
  const A = requireAdmin;
  const pageOf = (q) => ({ page: Math.max(1, parseInt(q.page, 10) || 1), limit: Math.min(100, Math.max(1, parseInt(q.limit, 10) || 20)) });

  r.get('/api/admin/overview', A, async (ctx) => ctx.json(await admin.overview()));

  // ---- assets ----
  r.get('/api/admin/assets', A, async (ctx) => {
    const { page, limit } = pageOf(ctx.query);
    const rs = await repos.assets.list({ status: ctx.query.status || undefined, q: ctx.query.q || undefined, category: ctx.query.category || undefined, sort: ctx.query.sort || 'newest', limit, offset: (page - 1) * limit });
    ctx.json({ items: rs.rows.map((a) => catalog.present(a, { admin: true })), total: rs.total, page, pages: Math.max(1, Math.ceil(rs.total / limit)) });
  });
  r.get('/api/admin/assets/:id', A, async (ctx) => ctx.json(await admin.assetDetail(ctx.params.id)));
  const origin = (ctx) => `http://127.0.0.1:${ctx.req.socket.localPort}`;
  r.post('/api/admin/assets', A, async (ctx) => {
    const a = await cover.afterSave(await catalog.createAsset(ctx.body, ctx.files), origin(ctx));
    ctx.json({ ok: true, asset: catalog.present(a, { admin: true }) }, 201);
  });
  const update = async (ctx) => { const a = await cover.afterSave(await catalog.updateAsset(ctx.params.id, ctx.body, ctx.files), origin(ctx)); ctx.json({ ok: true, asset: catalog.present(a, { admin: true }) }); };
  r.post('/api/admin/assets/:id/cover/regenerate', A, async (ctx) => {
    const a = await cover.regenerate(ctx.params.id, origin(ctx)); if (!a) throw notFound('That item does not exist.');
    ctx.json({ ok: true, asset: catalog.present(a, { admin: true }) });
  });
  r.patch('/api/admin/assets/:id', A, update);
  r.put('/api/admin/assets/:id', A, update);
  r.delete('/api/admin/assets/:id', A, async (ctx) => {
    if (!(await repos.assets.byId(ctx.params.id))) throw notFound('That item does not exist.');
    await catalog.deleteAsset(ctx.params.id); ctx.json({ ok: true });
  });

  // ---- orders ----
  // Paid items are switched off: the order screens answer "no" instead of
  // exposing sales data. The handlers below are kept for when the switch is on.
  const paidOff = (ctx) => { if (!d.config.payment.enabled) throw notFound('Not found.'); return ctx; };

  r.get('/api/admin/orders', A, async (ctx) => {
    paidOff(ctx);
    const { page, limit } = pageOf(ctx.query);
    const rs = await repos.orders.list({ status: ctx.query.status || '', q: ctx.query.q || '', limit, offset: (page - 1) * limit });
    const totals = await repos.orders.totals();
    ctx.json({ orders: rs.rows.map((o) => ({ number: o.number, customer: o.customerName, email: o.customerEmail, assetTitle: o.assetTitle, assetSlug: o.assetSlug, amount: o.amount, currency: o.currency, status: o.status, provider: o.provider, cardBrand: o.cardBrand, cardLast4: o.cardLast4, failureReason: o.failureReason, createdAt: o.createdAt, paidAt: o.paidAt })), total: rs.total, page, pages: Math.max(1, Math.ceil(rs.total / limit)), totals });
  });
  r.post('/api/admin/orders/:number/refund', A, async (ctx) => { paidOff(ctx); const o = await commerce.refund(ctx.params.number); ctx.json({ ok: true, status: o.status }); });
  r.post('/api/admin/orders/:number/mark-paid', A, async (ctx) => { paidOff(ctx); const o = await commerce.markPaid(ctx.params.number); ctx.json({ ok: true, status: o.status }); });

  // ---- users ----
  r.get('/api/admin/users', A, async (ctx) => {
    const { page, limit } = pageOf(ctx.query);
    const rs = await repos.users.list({ q: ctx.query.q || '', status: ctx.query.status || '', limit, offset: (page - 1) * limit });
    const counts = await repos.users.counts();
    ctx.json({ users: rs.rows.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, emailVerified: !!u.email_verified, createdAt: u.created_at, lastLoginAt: u.last_login_at, downloads: Number(u.download_count), spent: Number(u.spent), owned: Number(u.owned), isDemo: !!u.is_demo })), total: rs.total, page, pages: Math.max(1, Math.ceil(rs.total / limit)), counts });
  });
  r.get('/api/admin/users/:id', A, async (ctx) => {
    const u = await repos.users.byId(ctx.params.id); if (!u) throw notFound('User not found.');
    const ents = await repos.entitlements.forUser(u.id);
    const { rows } = await repos.assets.list({ ids: ents.map((e) => e.assetId), limit: 200 });
    const by = Object.fromEntries(rows.map((a) => [a.id, a]));
    ctx.json({ user: repos.users.pub(u), access: ents.filter((e) => by[e.assetId]).map((e) => ({ assetId: e.assetId, title: by[e.assetId].title, slug: by[e.assetId].slug, source: e.source, since: e.createdAt })) });
  });
  r.patch('/api/admin/users/:id', A, async (ctx) => {
    const u = await repos.users.byId(ctx.params.id); if (!u) throw notFound('User not found.');
    const patch = {};
    if (ctx.body.status !== undefined) { if (!['active', 'suspended'].includes(ctx.body.status)) throw bad('invalid_status', 'Status must be active or suspended.'); patch.status = ctx.body.status; }
    if (ctx.body.role !== undefined) { if (!['member', 'admin'].includes(ctx.body.role)) throw bad('invalid_role', 'Role must be member or admin.'); patch.role = ctx.body.role; }
    if (u.email === config.demo.email && patch.role === 'admin') throw forbidden('demo_restricted', 'The public demo identity cannot be promoted to admin.');
    if (u.id === ctx.user.id && (patch.status === 'suspended' || patch.role === 'member')) throw forbidden('self_change', 'You cannot lock yourself out. Ask another admin.');
    const nu = await repos.users.update(u.id, patch);
    if (patch.status === 'suspended') await sessions.destroyForUser(u.id);
    ctx.json({ ok: true, user: repos.users.pub(nu) });
  });
  r.post('/api/admin/users/:id/grant', A, async (ctx) => ctx.json({ ok: true, ...(await commerce.grantAccess(ctx.params.id, String(ctx.body.assetId || ''))) }));
  r.post('/api/admin/users/:id/revoke', A, async (ctx) => ctx.json({ ok: true, ...(await commerce.revokeAccess(ctx.params.id, String(ctx.body.assetId || ''))) }));

  // ---- reviews ----
  r.get('/api/admin/reviews', A, async (ctx) => {
    const { page, limit } = pageOf(ctx.query);
    const rs = await repos.reviews.list({ status: ctx.query.status || '', limit, offset: (page - 1) * limit });
    ctx.json({ reviews: rs.rows, total: rs.total, page, pages: Math.max(1, Math.ceil(rs.total / limit)) });
  });
  r.patch('/api/admin/reviews/:id', A, async (ctx) => {
    if (!['published', 'hidden', 'pending'].includes(ctx.body.status)) throw bad('invalid_status', 'Status must be published, hidden or pending.');
    if (!(await repos.reviews.byId(ctx.params.id))) throw notFound('Review not found.');
    await repos.reviews.setStatus(ctx.params.id, ctx.body.status); ctx.json({ ok: true });
  });
  r.delete('/api/admin/reviews/:id', A, async (ctx) => { await repos.reviews.delete(ctx.params.id); ctx.json({ ok: true }); });

  // ---- settings, system ----
  r.get('/api/admin/settings', A, async (ctx) => ctx.json(await admin.settings()));
  r.put('/api/admin/settings', A, async (ctx) => ctx.json(await admin.saveSettings(ctx.body)));
  r.get('/api/admin/system', A, async (ctx) => ctx.json(await admin.system({ mailer: d.mailer, payments: d.payments, auth: d.services.auth, sessions, limiterStore: d.limiterStore })));
  r.post('/api/admin/demo/clear', A, async (ctx) => ctx.json({ ok: true, ...(await admin.clearDemo()) }));
};
