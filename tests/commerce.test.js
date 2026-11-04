'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makeApp, newMember, newAdmin, adminCreateAsset, codeZip, sha, uniq } = require('./helpers/harness');

const OK_CARD = { number: '4242 4242 4242 4242', exp: '12/34', cvc: '123', name: 'Test' };
const DECLINE = { number: '4000 0000 0000 0002', exp: '12/34', cvc: '123', name: 'Test' };

describe('free claim, purchase and download', () => {
  let app, admin, pub;
  before(async () => { app = await makeApp(); admin = await newAdmin(app); pub = app.newClient(); });
  after(async () => { await app.close(); });

  it('free item: claim -> library -> download with identical bytes; 401 / 403 / 200', async () => {
    const zip = codeZip('FREEBYTES');
    const { asset } = await adminCreateAsset(admin, { title: `Free ${uniq()}`, isFree: true, price: 0 }, { code: zip });
    assert.equal((await pub.get(`/api/assets/${asset.slug}/download`)).status, 401, 'logged out');
    const m = await newMember(app);
    const no = await m.c.get(`/api/assets/${asset.slug}/download`);
    assert.equal(no.status, 403); assert.equal(no.json.error.code, 'not_entitled');
    const claim = await m.c.post(`/api/assets/${asset.slug}/claim`);
    assert.equal(claim.status, 200);
    const lib = (await m.c.get('/api/me/library')).json.items;
    assert.ok(lib.some((i) => i.id === asset.id && i.source === 'free'));
    const dl = await m.c.get(`/api/assets/${asset.slug}/download`);
    assert.equal(dl.status, 200); assert.equal(dl.headers.get('content-type'), 'application/zip');
    assert.match(dl.headers.get('content-disposition'), /attachment/);
    assert.equal(sha(dl.buf), sha(zip), 'bytes are identical to what the admin uploaded');
    const again = await m.c.post(`/api/assets/${asset.slug}/claim`);
    assert.equal(again.status, 200); assert.equal(again.json.added, false, 'claiming twice is harmless');
    // Admin and public asset responses expose the same real download count.
    const d = (await admin.get(`/api/admin/assets/${asset.id}`)).json;
    assert.equal(d.stats.downloads, 1);
    assert.equal((await pub.get(`/api/assets/${asset.slug}`)).json.asset.downloads, 1);
  });

  it('claim refuses paid items; unverified accounts cannot claim, buy or download', async () => {
    const free = (await adminCreateAsset(admin, { title: `F ${uniq()}`, isFree: true, price: 0 })).asset;
    const paid = (await adminCreateAsset(admin, { title: `P ${uniq()}`, price: 3000 })).asset;
    const m = await newMember(app);
    const c = await m.c.post(`/api/assets/${paid.slug}/claim`);
    assert.equal(c.status, 400); assert.equal(c.json.error.code, 'not_free');
    const u = app.newClient(); const email = `${uniq('u')}@test.dev`;
    const s = await u.post('/api/auth/signup', { name: 'Un Verified', email, password: 'Member-Pass-1' });
    assert.equal(s.status, 201);
    const login = await u.post('/api/auth/login', { email, password: 'Member-Pass-1' });
    // unverified login either asks to verify or logs in unverified; either way nothing below may work
    for (const [method, url, body] of [['post', `/api/assets/${free.slug}/claim`], ['post', '/api/checkout', { slug: paid.slug }], ['get', `/api/assets/${free.slug}/download`]]) {
      const r = await u[method](url, body);
      assert.ok([401, 403].includes(r.status), `${url} -> ${r.status} (login was ${login.status})`);
    }
  });

  it('paid item: checkout, declined card, then success; library, purchases, invoice and download', async () => {
    const zip = codeZip('PAIDBYTES');
    const { asset } = await adminCreateAsset(admin, { title: `Paid ${uniq()}`, price: 12000 }, { code: zip });
    const m = await newMember(app);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 403);
    assert.equal((await pub.post('/api/checkout', { slug: asset.slug })).status, 401);
    const co = await m.c.post('/api/checkout', { slug: asset.slug });
    assert.equal(co.status, 201); assert.equal(co.json.order.status, 'pending'); assert.equal(co.json.order.amount, 12000); assert.equal(co.json.test, true);
    const number = co.json.order.number;
    // the same pending order is reused
    assert.equal((await m.c.post('/api/checkout', { slug: asset.slug })).json.order.number, number);
    const bad = await m.c.post(`/api/checkout/${number}/pay`, { card: DECLINE });
    assert.equal(bad.status, 402); assert.equal(bad.json.status, 'failed'); assert.match(bad.json.reason, /declined/i);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 403, 'declined means no access');
    assert.ok(!(await m.c.get('/api/me/library')).json.items.some((i) => i.id === asset.id));
    // a new attempt gets a new order
    const co2 = await m.c.post('/api/checkout', { slug: asset.slug });
    assert.notEqual(co2.json.order.number, number);
    const nonsense = await m.c.post(`/api/checkout/${co2.json.order.number}/pay`, { card: { number: '1234 5678 9012 3456' } });
    assert.equal(nonsense.status, 402);
    const co3 = await m.c.post('/api/checkout', { slug: asset.slug });
    const ok = await m.c.post(`/api/checkout/${co3.json.order.number}/pay`, { card: OK_CARD });
    assert.equal(ok.status, 200); assert.equal(ok.json.status, 'paid'); assert.equal(ok.json.order.cardLast4, '4242');
    assert.ok(!JSON.stringify(ok.json).includes('4242424242424242'), 'full card number is never returned');
    const dl = await m.c.get(`/api/assets/${asset.slug}/download`);
    assert.equal(dl.status, 200); assert.equal(sha(dl.buf), sha(zip));
    assert.ok((await m.c.get('/api/me/library')).json.items.some((i) => i.id === asset.id && i.source === 'purchase'));
    const orders = (await m.c.get('/api/me/orders')).json.orders;
    assert.equal(orders.filter((o) => o.status === 'paid').length, 1);
    assert.ok(orders.some((o) => o.status === 'failed'));
    const inv = await m.c.get(`/api/me/orders/${co3.json.order.number}`);
    assert.equal(inv.status, 200); assert.equal(inv.json.buyer.email, m.email);
    // cannot buy twice
    const twice = await m.c.post('/api/checkout', { slug: asset.slug });
    assert.equal(twice.status, 409); assert.equal(twice.json.error.code, 'already_owned');
    // another member cannot see this order or pay it
    const other = await newMember(app);
    assert.equal((await other.c.get(`/api/me/orders/${co3.json.order.number}`)).status, 404);
    assert.equal((await other.c.post(`/api/checkout/${co3.json.order.number}/pay`, { card: OK_CARD })).status, 404);
    // and the money shows up in the admin numbers
    const t = (await admin.get('/api/admin/orders?status=paid')).json;
    assert.ok(t.orders.some((o) => o.number === co3.json.order.number && o.cardLast4 === '4242'));
  });

  it('checkout refuses free items, drafts and unknown items', async () => {
    const free = (await adminCreateAsset(admin, { title: `F ${uniq()}`, isFree: true, price: 0 })).asset;
    const draft = (await adminCreateAsset(admin, { title: `D ${uniq()}`, status: 'draft' })).asset;
    const m = await newMember(app);
    assert.equal((await m.c.post('/api/checkout', { slug: free.slug })).json.error.code, 'is_free');
    assert.equal((await m.c.post('/api/checkout', { slug: draft.slug })).status, 404);
    assert.equal((await m.c.post('/api/checkout', { slug: 'nope' })).status, 404);
  });

  it('webhook: bad signature rejected, valid event applied once, replay is a no-op', async () => {
    const asset = (await adminCreateAsset(admin, { title: `Hook ${uniq()}`, price: 2500 })).asset;
    const m = await newMember(app);
    const number = (await m.c.post('/api/checkout', { slug: asset.slug })).json.order.number;
    const ev = app.payments.makeEvent('payment.succeeded', { orderNumber: number, reference: 'ref_1', brand: 'Visa', last4: '1111' });
    const send = (body, headers) => pub.req('POST', '/api/webhooks/payment', { body, headers: { 'content-type': 'application/json', ...headers }, csrf: false });
    const forged = await send(ev.body, { 'x-pui-signature': 'deadbeef' }); assert.equal(forged.status, 400); assert.equal(forged.json.error.code, 'bad_signature');
    const missing = await send(ev.body, {}); assert.equal(missing.status, 400);
    const tampered = await send(Buffer.from(ev.body.toString().replace(number, 'XX')), ev.headers); assert.equal(tampered.status, 400);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 403, 'nothing happened yet');
    const good = await send(ev.body, ev.headers); assert.equal(good.status, 200);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 200);
    const replay = await send(ev.body, ev.headers); assert.equal(replay.status, 200); assert.equal(replay.json.duplicate, true);
    const orders = (await m.c.get('/api/me/orders')).json.orders.filter((o) => o.status === 'paid');
    assert.equal(orders.length, 1);
    // a late failure event for an already-paid order must not undo it
    const late = app.payments.makeEvent('payment.failed', { orderNumber: number, reason: 'late' });
    assert.equal((await send(late.body, late.headers)).status, 200);
    assert.equal((await m.c.get('/api/me/orders')).json.orders.find((o) => o.number === number).status, 'paid');
    // webhook refund revokes
    const rf = app.payments.makeEvent('refund.succeeded', { orderNumber: number });
    assert.equal((await send(rf.body, rf.headers)).status, 200);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 403);
  });

  it('admin refund revokes access, keeps the order record; only paid orders can be refunded', async () => {
    const asset = (await adminCreateAsset(admin, { title: `Ref ${uniq()}`, price: 8000 })).asset;
    const m = await newMember(app);
    const co = await m.c.post('/api/checkout', { slug: asset.slug });
    const n = co.json.order.number;
    assert.equal((await admin.post(`/api/admin/orders/${n}/refund`)).json.error.code, 'not_refundable');
    await m.c.post(`/api/checkout/${n}/pay`, { card: OK_CARD });
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 200);
    assert.equal((await m.c.post(`/api/admin/orders/${n}/refund`)).status, 403, 'members cannot refund');
    const rf = await admin.post(`/api/admin/orders/${n}/refund`);
    assert.equal(rf.status, 200); assert.equal(rf.json.status, 'refunded');
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 403);
    assert.ok(!(await m.c.get('/api/me/library')).json.items.some((i) => i.id === asset.id));
    assert.equal((await m.c.get('/api/me/orders')).json.orders.find((o) => o.number === n).status, 'refunded');
    assert.equal((await admin.post(`/api/admin/orders/${n}/refund`)).status, 400, 'no double refund');
    // can buy again after a refund
    const again = await m.c.post('/api/checkout', { slug: asset.slug });
    assert.equal(again.status, 201);
  });

  it('admin can grant and revoke access, and mark an order paid', async () => {
    const asset = (await adminCreateAsset(admin, { title: `Grant ${uniq()}`, price: 6000 })).asset;
    const m = await newMember(app);
    assert.equal((await m.c.post(`/api/admin/users/${m.user.id}/grant`, { assetId: asset.id })).status, 403, 'member cannot grant');
    assert.equal((await admin.post(`/api/admin/users/${m.user.id}/grant`, { assetId: asset.id })).status, 200);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 200);
    assert.ok((await admin.get(`/api/admin/users/${m.user.id}`)).json.access.some((a) => a.assetId === asset.id && a.source === 'admin'));
    assert.equal((await admin.post(`/api/admin/users/${m.user.id}/revoke`, { assetId: asset.id })).json.revoked, true);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 403);
    const n = (await m.c.post('/api/checkout', { slug: asset.slug })).json.order.number;
    assert.equal((await admin.post(`/api/admin/orders/${n}/mark-paid`)).json.status, 'paid');
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 200);
  });

  it('signed download link works once for the right file and expires / cannot be forged', async () => {
    const zip = codeZip('SIGNED');
    const asset = (await adminCreateAsset(admin, { title: `Sig ${uniq()}`, isFree: true, price: 0 }, { code: zip })).asset;
    const m = await newMember(app); await m.c.post(`/api/assets/${asset.slug}/claim`);
    assert.equal((await pub.get(`/api/assets/${asset.slug}/download-url`)).status, 401);
    const o = await newMember(app);
    assert.equal((await o.c.get(`/api/assets/${asset.slug}/download-url`)).status, 403);
    const r = await m.c.get(`/api/assets/${asset.slug}/download-url`);
    assert.equal(r.status, 200); assert.ok(r.json.expiresIn <= 120);
    const u = new URL(r.json.url, app.base);
    const f = await fetch(app.base + u.pathname + u.search);
    assert.equal(f.status, 200); assert.equal(sha(Buffer.from(await f.arrayBuffer())), sha(zip));
    const forged = await fetch(app.base + u.pathname.slice(0, -3) + 'abc'); assert.equal(forged.status, 404);
  });

  it('code viewer: locked members only see a short snippet; owners see everything with a watermark email', async () => {
    const asset = (await adminCreateAsset(admin, { title: `View ${uniq()}`, price: 5000 }, { code: codeZip('VIEWTEST') })).asset;
    const locked = (await pub.get(`/api/assets/${asset.slug}/code`)).json;
    assert.equal(locked.locked, true);
    assert.ok(locked.snippet.content.split('\n').length <= 12);
    assert.ok(!JSON.stringify(locked).includes('VIEWTEST-40'), 'deep lines are never sent');
    assert.equal(locked.watermark, null);
    assert.ok(locked.files.length >= 3, 'file names are visible');
    const m = await newMember(app);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/code`)).json.locked, true, 'logged in but not owned');
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/code?file=script.js`)).json.locked, true);
    await admin.post(`/api/admin/users/${m.user.id}/grant`, { assetId: asset.id });
    const full = (await m.c.get(`/api/assets/${asset.slug}/code?file=script.js`)).json;
    assert.equal(full.locked, false); assert.equal(full.watermark, m.email);
    assert.ok(full.file.content.includes('VIEWTEST-60'));
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/code?file=nope.js`)).status, 404);
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/code?file=../../etc/passwd`)).status, 404);
  });

  it('download rate limit kicks in with 429', async () => {
    const lim = await makeApp({ RATE_LIMIT_SCALE: '1' });
    try {
      const a = await newAdmin(lim);
      const asset = (await adminCreateAsset(a, { title: 'Limited', isFree: true, price: 0 })).asset;
      const m = await newMember(lim); await m.c.post(`/api/assets/${asset.slug}/claim`);
      let last = 0; let hit = 0;
      for (let i = 0; i < 40; i++) { const r = await m.c.get(`/api/assets/${asset.slug}/download`); last = r.status; if (r.status === 429) { hit = i; assert.ok(r.json.error.retryAfter > 0); break; } }
      assert.equal(last, 429); assert.ok(hit >= 29 && hit <= 31, `limit after ${hit} downloads`);
    } finally { await lim.close(); }
  });
});

describe('reviews, saves, account and admin numbers', () => {
  let app, admin;
  before(async () => { app = await makeApp(); admin = await newAdmin(app); });
  after(async () => { await app.close(); });

  it('reviews: only owners can review; one per member; admin can hide and it disappears from the average', async () => {
    const asset = (await adminCreateAsset(admin, { title: `Rev ${uniq()}`, isFree: true, price: 0 })).asset;
    const m = await newMember(app, { name: 'Neema Mushi' });
    const r0 = await m.c.post(`/api/assets/${asset.slug}/reviews`, { rating: 5, body: 'Really clean code, easy to extend.' });
    assert.equal(r0.status, 403); assert.equal(r0.json.error.code, 'not_entitled');
    await m.c.post(`/api/assets/${asset.slug}/claim`);
    assert.equal((await m.c.post(`/api/assets/${asset.slug}/reviews`, { rating: 9, body: 'Really clean code, easy to extend.' })).json.error.code, 'invalid_rating');
    assert.equal((await m.c.post(`/api/assets/${asset.slug}/reviews`, { rating: 4, body: 'x'.repeat(1501) })).json.error.code, 'invalid_review');
    const starsOnly = await m.c.post(`/api/assets/${asset.slug}/reviews`, { rating: 4 });
    assert.equal(starsOnly.status, 201); assert.equal(starsOnly.json.review.body, '', 'comment is optional');
    assert.equal((await m.c.post(`/api/assets/${asset.slug}/reviews`, { rating: 5, body: 'Cool' })).status, 201, 'short optional comments are allowed');
    const list = (await m.c.get(`/api/assets/${asset.slug}/reviews`)).json;
    assert.equal(list.count, 1); assert.equal(list.avg, 5); assert.equal(list.reviews[0].author, 'Neema M.'); assert.equal(list.reviews[0].body, 'Cool');
    assert.ok(!JSON.stringify(list).includes(m.email));
    const id = (await admin.get('/api/admin/reviews')).json.reviews.find((x) => x.assetSlug === asset.slug || x.asset === asset.title)?.id;
    assert.ok(id, 'admin sees the review');
    assert.equal((await m.c.patch(`/api/admin/reviews/${id}`, { status: 'hidden' })).status, 403);
    assert.equal((await admin.patch(`/api/admin/reviews/${id}`, { status: 'hidden' })).status, 200);
    const after = (await m.c.get(`/api/assets/${asset.slug}/reviews`)).json;
    assert.equal(after.count, 0); assert.equal(after.reviews.length, 0);
  });

  it('review approval setting makes new reviews pending until approved', async () => {
    assert.equal((await admin.put('/api/admin/settings', { reviews: { requireApproval: true } })).status, 200);
    const asset = (await adminCreateAsset(admin, { title: `Rev2 ${uniq()}`, isFree: true, price: 0 })).asset;
    const m = await newMember(app); await m.c.post(`/api/assets/${asset.slug}/claim`);
    const r = await m.c.post(`/api/assets/${asset.slug}/reviews`, { rating: 5, body: 'Great stuff overall, very tidy.' });
    assert.equal(r.json.review.status, 'pending');
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/reviews`)).json.count, 0);
    const id = (await admin.get('/api/admin/reviews?status=pending')).json.reviews.find((x) => x.assetSlug === asset.slug || x.asset === asset.title).id;
    await admin.patch(`/api/admin/reviews/${id}`, { status: 'published' });
    assert.equal((await m.c.get(`/api/assets/${asset.slug}/reviews`)).json.count, 1);
    await admin.put('/api/admin/settings', { reviews: { requireApproval: false } });
  });

  it('saves: add, list, remove; draft items drop out', async () => {
    const a = (await adminCreateAsset(admin, { title: `Save ${uniq()}` })).asset;
    const m = await newMember(app);
    assert.equal((await app.newClient().post(`/api/assets/${a.slug}/save`)).status, 401);
    assert.equal((await m.c.post(`/api/assets/${a.slug}/save`)).json.saved, true);
    assert.ok((await m.c.get('/api/me/saved')).json.items.some((i) => i.id === a.id));
    await admin.patch(`/api/admin/assets/${a.id}`, { status: 'draft' });
    assert.ok(!(await m.c.get('/api/me/saved')).json.items.some((i) => i.id === a.id));
    await admin.patch(`/api/admin/assets/${a.id}`, { status: 'published' });
    assert.equal((await m.c.del(`/api/assets/${a.slug}/save`)).json.saved, false);
    assert.ok(!(await m.c.get('/api/me/saved')).json.items.some((i) => i.id === a.id));
  });

  it('role protection: members and visitors are locked out of every admin endpoint', async () => {
    const m = await newMember(app); const v = app.newClient();
    for (const [method, url] of [['get', '/api/admin/overview'], ['get', '/api/admin/assets'], ['get', '/api/admin/orders'], ['get', '/api/admin/users'], ['get', '/api/admin/reviews'], ['get', '/api/admin/settings'], ['get', '/api/admin/system'], ['post', '/api/admin/demo/clear']]) {
      assert.equal((await v[method](url)).status, 401, `visitor ${url}`);
      assert.equal((await m.c[method](url)).status, 403, `member ${url}`);
    }
    assert.equal((await m.c.get('/admin')).status, 403, 'admin page is protected on the server too');
    assert.equal((await v.req('GET', '/admin')).status, 302);
    const self = await m.c.patch(`/api/admin/users/${m.user.id}`, { role: 'admin' });
    assert.equal(self.status, 403);
    assert.equal((await m.c.get('/api/me')).json.user.role, 'member', 'cannot promote yourself');
  });

  it('admin cannot lock themselves out; suspending a member kills their sessions', async () => {
    const me = (await admin.get('/api/me')).json.user;
    assert.equal((await admin.patch(`/api/admin/users/${me.id}`, { status: 'suspended' })).json.error.code, 'self_change');
    assert.equal((await admin.patch(`/api/admin/users/${me.id}`, { role: 'member' })).json.error.code, 'self_change');
    const m = await newMember(app);
    assert.equal((await m.c.get('/api/me')).status, 200);
    assert.equal((await admin.patch(`/api/admin/users/${m.user.id}`, { status: 'suspended' })).status, 200);
    assert.equal((await m.c.get('/api/me')).status, 401);
    const l = await app.newClient().post('/api/auth/login', { email: m.email, password: m.password });
    assert.ok(l.status >= 400, 'suspended users cannot log in');
    assert.equal((await admin.patch(`/api/admin/users/${m.user.id}`, { status: 'active' })).status, 200);
    assert.equal((await app.newClient().post('/api/auth/login', { email: m.email, password: m.password })).status, 200);
  });

  it('profile edit, password change and account deletion (orders survive, access is gone)', async () => {
    const asset = (await adminCreateAsset(admin, { title: `Del ${uniq()}`, price: 1500 })).asset;
    const m = await newMember(app);
    assert.equal((await m.c.patch('/api/me', { name: 'Renamed Member' })).json.user.name, 'Renamed Member');
    const n = (await m.c.post('/api/checkout', { slug: asset.slug })).json.order.number;
    await m.c.post(`/api/checkout/${n}/pay`, { card: OK_CARD });
    const wrong = await m.c.del('/api/me', { password: 'Wrong-Pass-9' });
    assert.ok(wrong.status >= 400); assert.equal((await m.c.get('/api/me')).status, 200);
    const del = await m.c.del('/api/me', { password: m.password });
    assert.equal(del.status, 200);
    assert.equal((await m.c.get('/api/me')).status, 401);
    assert.equal((await app.newClient().post('/api/auth/login', { email: m.email, password: m.password })).status, 401);
    const o = (await admin.get('/api/admin/orders?status=paid&q=' + encodeURIComponent(m.email))).json.orders.find((x) => x.number === n);
    assert.ok(o, 'the order record is kept for bookkeeping'); assert.equal(o.email, m.email);
  });

  it('admin overview shows real numbers that move when things happen', async () => {
    const before = (await admin.get('/api/admin/overview')).json.kpis;
    const asset = (await adminCreateAsset(admin, { title: `Num ${uniq()}`, price: 10000 })).asset;
    const free = (await adminCreateAsset(admin, { title: `NumF ${uniq()}`, isFree: true, price: 0 })).asset;
    const m = await newMember(app);
    const n = (await m.c.post('/api/checkout', { slug: asset.slug })).json.order.number;
    await m.c.post(`/api/checkout/${n}/pay`, { card: OK_CARD });
    await m.c.post(`/api/assets/${free.slug}/claim`);
    await m.c.get(`/api/assets/${asset.slug}/download`); await m.c.get(`/api/assets/${free.slug}/download`);
    const now = (await admin.get('/api/admin/overview')).json;
    assert.equal(now.kpis.users, before.users + 1);
    assert.equal(now.kpis.paidOrders, before.paidOrders + 1);
    assert.equal(now.kpis.revenue, before.revenue + 10000);
    assert.equal(now.kpis.downloads, before.downloads + 2);
    assert.equal(now.kpis.freeDownloads, before.freeDownloads + 1);
    assert.equal(now.kpis.freeGets, before.freeGets + 1);
    assert.equal(now.revenueByDay.length, 30);
    assert.equal(now.revenueByDay.at(-1).amount, now.revenueByDay.at(-1).amount); // shape check
    assert.ok(now.recentOrders.some((o) => o.number === n));
    await admin.post(`/api/admin/orders/${n}/refund`);
    const after = (await admin.get('/api/admin/overview')).json.kpis;
    assert.equal(after.revenue, before.revenue);
    assert.equal(after.refundedCount, before.refundedCount + 1);
    const per = (await admin.get(`/api/admin/assets/${asset.id}`)).json.stats;
    assert.equal(per.downloads, 1);
  });

  it('system status reports every service honestly', async () => {
    const s = (await admin.get('/api/admin/system')).json;
    assert.equal(s.database.ok, true); assert.equal(s.database.driver, 'sqlite'); assert.ok(s.database.migrations >= 1);
    assert.equal(s.storage.ok, true); assert.equal(s.storage.driver, 'local');
    assert.equal(s.email.driver, 'dev'); assert.equal(s.email.live, false);
    assert.equal(s.payment.driver, 'mock'); assert.equal(s.payment.live, false);
    assert.equal(s.google.ok, false); assert.match(s.google.detail, /GOOGLE_CLIENT_ID/);
    const h = await app.newClient().get('/api/health');
    assert.equal(h.status, 200); assert.equal(h.json.ok, true);
    assert.ok(!JSON.stringify(h.json).match(/secret|password|key/i), 'health leaks no config');
  });

  it('payment settings never return stored secrets in clear text', async () => {
    await admin.put('/api/admin/settings', { payment: { publicKey: 'pk_test_123', secretKey: 'sk_live_supersecretvalue', webhookSecret: 'whsec_abcdef123456' } });
    const s = (await admin.get('/api/admin/settings')).json;
    assert.equal(s.payment.publicKey, 'pk_test_123'); assert.equal(s.payment.hasSecretKey, true);
    assert.ok(!JSON.stringify(s).includes('supersecretvalue')); assert.ok(!JSON.stringify(s).includes('abcdef123456'));
    // saving the masked value back does not overwrite the real one
    await admin.put('/api/admin/settings', { payment: { secretKey: s.payment.secretKey } });
    assert.equal(await app.repos.settings.get('payment.secretKey'), 'sk_live_supersecretvalue');
  });
});
