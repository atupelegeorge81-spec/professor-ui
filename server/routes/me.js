'use strict';
const { notFound } = require('../util/errors');
const { requireUser, requireVerified } = require('../http/middleware');

module.exports = function register(r, d) {
  const { config, repos, services: { auth, catalog, commerce }, limiter } = d;

  r.get('/api/me', requireUser, async (ctx) => ctx.json({ user: ctx.user }));
  r.patch('/api/me', requireUser, async (ctx) => { const u = await auth.updateProfile(ctx.user, ctx.body); ctx.json({ user: repos.users.pub(u) }); });
  r.post('/api/me/password', requireUser, limiter('pw', 10, 900e3, (c) => c.user.id), async (ctx) => ctx.json(await auth.changePassword(ctx.user, { current: ctx.body.current, next: ctx.body.next }, ctx.sessionId)));
  r.delete('/api/me', requireUser, limiter('del', 5, 900e3, (c) => c.user.id), async (ctx) => {
    await auth.deleteAccount(ctx.user, ctx.body); ctx.clearCookie('pui_sid'); ctx.user = null; ctx.json({ ok: true });
  });

  r.get('/api/me/library', requireUser, async (ctx) => {
    if (ctx.user.readOnlyDemo) {
      // Only public catalogue metadata is displayed. These are not owned or
      // granted items; no sample entitlement or download record is created.
      const { rows } = await repos.assets.list({ status: 'published', free: true, limit: 3 });
      return ctx.json({ sample: true, items: rows.map((a) => ({ ...catalog.present(a), source: 'demo', addedAt: a.createdAt, status: a.status })) });
    }
    const ents = await repos.entitlements.forUser(ctx.user.id);
    const { rows } = await repos.assets.list({ ids: ents.map((e) => e.assetId), limit: 200 });
    const by = Object.fromEntries(rows.map((a) => [a.id, a]));
    ctx.json({ items: ents.filter((e) => by[e.assetId]).map((e) => ({ ...catalog.present(by[e.assetId]), source: e.source, addedAt: e.createdAt, status: by[e.assetId].status })) });
  });

  r.get('/api/me/saved', requireUser, async (ctx) => {
    if (ctx.user.readOnlyDemo) return ctx.json({ items: [], sample: true });
    const ids = await repos.saves.idsForUser(ctx.user.id);
    const { rows } = await repos.assets.list({ ids, status: 'published', limit: 200 });
    const own = new Set(await repos.entitlements.idsForUser(ctx.user.id));
    const order = Object.fromEntries(ids.map((id, i) => [id, i]));
    ctx.json({ items: rows.sort((a, b) => order[a.id] - order[b.id]).map((a) => ({ ...catalog.present(a), owned: own.has(a.id) })) });
  });

  const presentOrder = (o) => ({ number: o.number, assetTitle: o.assetTitle, assetSlug: o.assetSlug, amount: o.amount, currency: o.currency, status: o.status, cardBrand: o.cardBrand, cardLast4: o.cardLast4, createdAt: o.createdAt, paidAt: o.paidAt, refundedAt: o.refundedAt, failureReason: o.failureReason });
  // Paid items are switched off: no order history is served at all, so no amount
  // or payment wording can reach a page. Historic rows stay in the database.
  r.get('/api/me/orders', requireUser, async (ctx) => {
    if (!config.payment.enabled) throw notFound('Not found.');
    ctx.json({ orders: ctx.user.readOnlyDemo ? [] : (await repos.orders.listForUser(ctx.user.id)).map(presentOrder) });
  });
  r.get('/api/me/orders/:number', requireUser, async (ctx) => {
    if (!config.payment.enabled) throw notFound('Not found.');
    if (ctx.user.readOnlyDemo) throw notFound('Order not found.');
    const o = await repos.orders.byNumber(ctx.params.number);
    if (!o || o.userId !== ctx.user.id) throw notFound('Order not found.');
    ctx.json({ order: presentOrder(o), buyer: { name: o.customerName, email: o.customerEmail }, seller: { name: config.store.name } });
  });

  // ---- checkout ----
  r.post('/api/checkout', requireVerified, limiter('checkout', 20, 600e3, (c) => c.user.id), async (ctx) => {
    const a = await repos.assets.bySlug(String(ctx.body.slug || ''));
    if (!a || a.status !== 'published') throw notFound('That item does not exist.');
    const o = await commerce.startCheckout(ctx.user, a);
    ctx.json({ order: presentOrder(o), provider: d.payments.name, mode: d.payments.mode || 'inline', test: d.payments.name === 'mock' }, 201);
  });
  r.get('/api/checkout/:number', requireUser, async (ctx) => {
    if (ctx.user.readOnlyDemo) throw notFound('Order not found.');
    const o = await repos.orders.byNumber(ctx.params.number);
    if (!o || o.userId !== ctx.user.id) throw notFound('Order not found.');
    ctx.json({ order: presentOrder(o) });
  });
  r.post('/api/checkout/:number/pay', requireVerified, limiter('pay', 12, 600e3, (c) => c.user.id), async (ctx) => {
    const res = await commerce.pay(ctx.user, ctx.params.number, ctx.body.card);
    ctx.json({ ok: res.status === 'paid', status: res.status, reason: res.reason || null, order: presentOrder(res.order) }, res.status === 'paid' ? 200 : 402);
  });

  r.post('/api/webhooks/payment', async (ctx) => ctx.json({ ok: true, ...(await commerce.processWebhook(ctx.rawBody || Buffer.alloc(0), ctx.req.headers)) }));
};
