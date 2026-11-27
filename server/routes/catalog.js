'use strict';
const { bad, notFound, forbidden } = require('../util/errors');
const { requireUser, requireVerified } = require('../http/middleware');

module.exports = function register(r, d) {
  const { repos, services: { catalog, commerce, downloads }, limiter } = d;

  async function loadAsset(ctx, { allowDraftForAdmin = true } = {}) {
    const a = await repos.assets.bySlug(ctx.params.slug);
    if (!a) throw notFound('That item does not exist.');
    if (a.status !== 'published' && !(allowDraftForAdmin && ctx.user && ctx.user.role === 'admin')) throw notFound('That item does not exist.');
    // Paid items are switched off: to the public they are simply not there. The
    // admin keeps full access so the catalogue can still be prepared.
    if (!d.config.payment.enabled && !a.isFree && !(ctx.user && ctx.user.role === 'admin')) throw notFound('That item does not exist.');
    return a;
  }

  r.get('/api/assets', async (ctx) => ctx.json(await catalog.listPublic(ctx.query, { admin: !!(ctx.user && ctx.user.role === 'admin' && !ctx.user.readOnlyDemo) })));

  r.get('/api/assets/facets', async (ctx) => {
    // While paid items are off the only listing is the free one, so the counts
    // must match what a visitor can actually open.
    const paidOn = d.config.payment.enabled;
    const live = (await repos.assets.list({ status: 'published', limit: 5000 })).rows.filter((a) => paidOn || a.isFree);
    const counts = {};
    for (const a of live) counts[a.category] = (counts[a.category] || 0) + 1;
    ctx.json({
      categories: catalog.CATEGORIES.map((c) => ({ ...c, count: counts[c.id] || 0 })),
      tags: (await repos.assets.allTags()).slice(0, 24), freeCount: await repos.assets.freeCount(),
      licenses: catalog.LICENSES, total: live.length,
    });
  });

  r.get('/api/assets/:slug', async (ctx) => {
    const a = await loadAsset(ctx);
    if (a.status === 'published' && !ctx.user?.readOnlyDemo) repos.assets.incrementViews(a.id).catch(() => {});
    const acc = await downloads.access(ctx.user, a);
    const saved = ctx.user && !ctx.user.readOnlyDemo ? await repos.saves.has(ctx.user.id, a.id) : false;
    const mine = ctx.user && !ctx.user.readOnlyDemo ? await repos.reviews.forUserAsset(ctx.user.id, a.id) : null;
    ctx.json({
      asset: catalog.present(a), license: catalog.LICENSES.find((l) => l.id === a.license),
      access: { owned: acc.owned, source: acc.source, saved, canReview: acc.owned, loggedIn: !!ctx.user, verified: !!(ctx.user && ctx.user.emailVerified), demo: !!ctx.user?.readOnlyDemo },
      myReview: mine ? { rating: mine.rating, body: mine.body, status: mine.status } : null,
      draft: a.status !== 'published',
    });
  });

  r.get('/api/assets/:slug/reviews', async (ctx) => {
    const a = await loadAsset(ctx);
    const rows = await repos.reviews.listForAsset(a.id);
    ctx.json({ reviews: rows.map((x) => ({ id: x.id, author: x.author, rating: x.rating, body: x.body, createdAt: x.createdAt })), avg: a.ratingAvg, count: a.ratingCount });
  });

  r.post('/api/assets/:slug/reviews', requireVerified, async (ctx) => {
    const a = await loadAsset(ctx, { allowDraftForAdmin: false });
    if (!(await repos.entitlements.has(ctx.user.id, a.id))) throw forbidden('not_entitled', 'Only members who own this item can review it.');
    const rating = parseInt(ctx.body.rating, 10); const body = String(ctx.body.body || '').trim();
    if (!(rating >= 1 && rating <= 5)) throw bad('invalid_rating', 'Pick a rating from 1 to 5 stars.');
    if (body.length > 1500) throw bad('invalid_review', 'Review text can be 1500 characters at most.');
    const needs = (await repos.settings.get('reviews.requireApproval', '0')) === '1';
    const rv = await repos.reviews.upsert({ assetId: a.id, userId: ctx.user.id, authorName: ctx.user.name.split(' ').map((p, i) => (i === 0 ? p : p[0] + '.')).join(' '), rating, body, status: needs ? 'pending' : 'published' });
    ctx.json({ ok: true, review: { rating: rv.rating, body: rv.body, status: rv.status } }, 201);
  });

  r.delete('/api/assets/:slug/reviews', requireUser, async (ctx) => {
    const a = await loadAsset(ctx);
    const rv = await repos.reviews.forUserAsset(ctx.user.id, a.id);
    if (rv) await repos.reviews.delete(rv.id);
    ctx.json({ ok: true });
  });

  r.post('/api/assets/:slug/save', requireUser, async (ctx) => { const a = await loadAsset(ctx); await repos.saves.add(ctx.user.id, a.id); ctx.json({ ok: true, saved: true }); });
  r.delete('/api/assets/:slug/save', requireUser, async (ctx) => { const a = await loadAsset(ctx); await repos.saves.remove(ctx.user.id, a.id); ctx.json({ ok: true, saved: false }); });

  r.post('/api/assets/:slug/claim', requireUser, async (ctx) => {
    const a = await loadAsset(ctx, { allowDraftForAdmin: false });
    ctx.json({ ok: true, ...(await commerce.claimFree(ctx.user, a)) });
  });

  // Code viewer: locked items only ever get a short blurred snippet.
  r.get('/api/assets/:slug/code', async (ctx) => {
    const a = await loadAsset(ctx);
    ctx.res.setHeader('Cache-Control', 'no-store');
    ctx.json(await downloads.viewer(ctx.user, a, ctx.query.file || null));
  });

  const dlLimit = [limiter('dl-user', 30, 3600e3, (c) => c.user ? c.user.id : c.ip), limiter('dl-ip', 90, 3600e3)];
  r.get('/api/assets/:slug/download', ...dlLimit, async (ctx) => {
    const a = await repos.assets.bySlug(ctx.params.slug);
    if (!a) throw notFound('That item does not exist.');
    const o = await downloads.open(ctx.user, a, ctx.ip);
    ctx.stream(o.stream, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${o.filename}"`, 'Content-Length': o.size, 'Cache-Control': 'private, no-store' });
  });
  r.get('/api/assets/:slug/download-url', ...dlLimit, async (ctx) => {
    const a = await repos.assets.bySlug(ctx.params.slug);
    if (!a) throw notFound('That item does not exist.');
    ctx.json(await downloads.signedLink(ctx.user, a, ctx.ip));
  });
};
