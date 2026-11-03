'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { sha256, hashPassword } = require('../server/util/crypto');
const { makeApp, newAdmin, newMember, adminCreateAsset } = require('./helpers/harness');

describe('public demo access', () => {
  let app; let admin; let member; let demo; let free; let paid; let demoUser; let usersBefore;
  before(async () => {
    app = await makeApp({ DEMO_ENABLED: '1' });
    admin = await newAdmin(app);
    member = await newMember(app);
    free = (await adminCreateAsset(admin, { title: 'Free sample', isFree: true })).asset;
    paid = (await adminCreateAsset(admin, { title: 'Private paid item', isFree: false })).asset;
    assert.ok(free && paid);
    usersBefore = (await admin.get('/api/admin/overview')).json.kpis.users;
  });
  after(async () => { await app.close(); });

  it('is explicit opt-in, CSRF-protected and creates a member-only short-lived session', async () => {
    assert.equal((await app.newClient().get('/api/config')).json.demo, true);
    const csrf = app.newClient();
    assert.equal((await csrf.post('/api/auth/demo', {}, { csrf: false })).json.error.code, 'csrf');
    demo = app.newClient();
    const r = await demo.post('/api/auth/demo', {});
    assert.equal(r.status, 200);
    demoUser = r.json.user;
    assert.equal(demoUser.role, 'member'); assert.equal(demoUser.isDemo, true); assert.equal(demoUser.readOnlyDemo, true);
    assert.match(demoUser.email, /\.invalid$/);
    assert.equal(demoUser.hasPassword, false); assert.equal(demoUser.googleLinked, false);
    const cookie = (r.headers.getSetCookie() || []).find((s) => s.startsWith('pui_sid='));
    assert.match(cookie, /max-age=3600/i);
    const row = await app.repos.sessions.get(sha256(demo.jar.pui_sid));
    const ttl = new Date(row.expires_at) - new Date(row.created_at);
    assert.ok(ttl > 59 * 60e3 && ttl <= 60 * 60e3 + 1000, `demo TTL ${ttl}`);
    assert.equal((await demo.get('/api/auth/me')).json.user.id, demoUser.id);
    assert.equal((await admin.get('/api/admin/overview')).json.kpis.users, usersBefore, 'demo is not counted as a customer');
    assert.equal((await admin.post('/api/auth/demo', {})).status, 409, 'a signed-in real account cannot be silently replaced');
  });

  it('has no admin access and cannot be promoted or granted real asset access', async () => {
    assert.equal((await demo.get('/admin')).status, 403);
    assert.equal((await demo.get('/admin/users')).status, 403);
    assert.equal((await demo.get('/api/admin/overview')).status, 403);
    assert.equal((await demo.get('/api/admin/users')).status, 403);
    const promote = await admin.patch(`/api/admin/users/${demoUser.id}`, { role: 'admin' });
    assert.equal(promote.status, 403); assert.equal(promote.json.error.code, 'demo_restricted');
    const grant = await admin.post(`/api/admin/users/${demoUser.id}/grant`, { assetId: paid.id });
    assert.equal(grant.status, 403); assert.equal(grant.json.error.code, 'demo_restricted');
    assert.equal((await app.repos.entitlements.forUser(demoUser.id)).length, 0);
  });

  it('shows only labelled public sample metadata without creating entitlements', async () => {
    const lib = await demo.get('/api/me/library');
    assert.equal(lib.status, 200); assert.equal(lib.json.sample, true);
    assert.ok(lib.json.items.length >= 1);
    assert.ok(lib.json.items.every((a) => a.source === 'demo' && a.isFree));
    assert.ok(!lib.json.items.some((a) => a.id === paid.id));
    assert.equal((await app.repos.entitlements.forUser(demoUser.id)).length, 0);
    assert.deepEqual((await demo.get('/api/me/orders')).json.orders, []);
    assert.deepEqual((await demo.get('/api/me/saved')).json.items, []);
    assert.equal((await demo.get('/dashboard')).status, 200);
  });

  it('blocks every mutation other than logout, including purchases and account deletion', async () => {
    const attempts = [
      () => demo.patch('/api/me', { name: 'Changed Name' }),
      () => demo.post('/api/me/password', { next: 'New-Password-123' }),
      () => demo.del('/api/me', { confirm: 'DELETE' }),
      () => demo.post('/api/auth/login', { email: member.email, password: member.password }),
      () => demo.post('/api/checkout', { slug: paid.slug }),
      () => demo.post(`/api/checkout/fake/pay`, { card: { number: '4242424242424242' } }),
      () => demo.post(`/api/assets/${free.slug}/claim`, {}),
      () => demo.post(`/api/assets/${free.slug}/save`, {}),
      () => demo.del(`/api/assets/${free.slug}/save`),
      () => demo.post(`/api/assets/${free.slug}/reviews`, { rating: 5, body: 'A review that must not be saved.' }),
      () => demo.post('/api/admin/demo/clear', {}),
    ];
    for (const attempt of attempts) {
      const r = await attempt(); assert.equal(r.status, 403); assert.equal(r.json.error.code, 'demo_read_only');
    }
    const unchanged = await app.repos.users.byId(demoUser.id);
    assert.equal(unchanged.name, 'Demo Visitor'); assert.equal(unchanged.password_hash, null);
    assert.equal((await app.repos.orders.listForUser(demoUser.id)).length, 0);
  });

  it('never downloads or unlocks a real file even if someone mistakenly inserts an entitlement', async () => {
    await app.repos.entitlements.grant({ userId: demoUser.id, assetId: paid.id, source: 'admin' });
    const beforeViews = (await app.repos.assets.byId(paid.id)).views;
    const details = await demo.get(`/api/assets/${paid.slug}`);
    assert.equal(details.json.access.owned, false); assert.equal(details.json.access.demo, true);
    assert.equal((await app.repos.assets.byId(paid.id)).views, beforeViews, 'demo visits do not alter analytics');
    const code = await demo.get(`/api/assets/${paid.slug}/code`);
    assert.equal(code.status, 200); assert.equal(code.json.locked, true);
    const d = await demo.get(`/api/assets/${paid.slug}/download`);
    assert.equal(d.status, 403); assert.equal(d.json.error.code, 'demo_read_only');
    const link = await demo.get(`/api/assets/${free.slug}/download-url`);
    assert.equal(link.status, 403); assert.equal(link.json.error.code, 'demo_read_only');
    assert.equal(await app.repos.downloads.total(), 0);
    assert.equal((await demo.get('/api/admin/overview')).status, 403);
  });

  it('does not change the existing behavior of unrelated seeded demo users', async () => {
    const seeded = await app.repos.users.create({ email: 'seed-member@test.dev', name: 'Seed Member', passwordHash: await hashPassword('Seed-Pass-123'), emailVerified: true, isDemo: true });
    const c = app.newClient();
    const login = await c.post('/api/auth/login', { email: seeded.email, password: 'Seed-Pass-123' });
    assert.equal(login.status, 200); assert.equal(login.json.user.isDemo, true); assert.equal(login.json.user.readOnlyDemo, false);
    assert.equal((await c.post(`/api/assets/${free.slug}/save`, {})).status, 200);
    await c.post('/api/auth/logout', {});
  });

  it('can log out without ending other sessions and a real admin can still log in', async () => {
    assert.equal((await demo.post('/api/auth/logout', {})).status, 200);
    assert.equal((await demo.get('/api/auth/me')).json.user, null);
    assert.equal((await admin.get('/api/admin/overview')).status, 200);
    assert.equal((await demo.post('/api/auth/login', { email: app.config.admin.email, password: app.config.admin.password })).status, 200);
    assert.equal((await demo.get('/api/admin/overview')).status, 200);
    await demo.post('/api/auth/logout', {});
  });

  it('invalidates the public demo session if its account is tampered with or demo is disabled', async () => {
    const c = app.newClient(); assert.equal((await c.post('/api/auth/demo', {})).status, 200);
    await app.repos.users.update(demoUser.id, { role: 'admin' });
    assert.equal((await c.get('/api/admin/overview')).status, 401);
    assert.equal((await c.get('/api/auth/me')).json.user, null);
    await app.repos.users.update(demoUser.id, { role: 'member' });
    const d = app.newClient(); assert.equal((await d.post('/api/auth/demo', {})).status, 200);
    app.config.demo.enabled = false;
    assert.equal((await d.get('/api/auth/me')).json.user, null);
    assert.equal((await app.newClient().post('/api/auth/demo', {})).status, 404);
    assert.equal((await admin.get('/api/admin/overview')).status, 200);
  });
});

describe('demo fail-closed and rate limiting', () => {
  it('is disabled by default and does not create an identity', async () => {
    const app = await makeApp();
    try {
      assert.equal((await app.newClient().get('/api/config')).json.demo, false);
      const r = await app.newClient().post('/api/auth/demo', {});
      assert.equal(r.status, 404); assert.equal(r.json.error.code, 'demo_disabled');
      assert.equal(await app.repos.users.byEmail(app.config.demo.email), undefined);
    } finally { await app.close(); }
  });

  it('never converts an existing real account at the reserved address', async () => {
    const app = await makeApp({ DEMO_ENABLED: '1' });
    try {
      const original = await app.repos.users.create({ email: app.config.demo.email, name: 'Real User', role: 'member', emailVerified: true });
      const c = app.newClient(); const r = await c.post('/api/auth/demo', {});
      assert.equal(r.status, 503); assert.equal(r.json.error.code, 'demo_unavailable');
      assert.equal((await c.get('/api/auth/me')).json.user, null);
      const unchanged = await app.repos.users.byId(original.id);
      assert.equal(unchanged.is_demo, 0); assert.equal(unchanged.name, 'Real User');
    } finally { await app.close(); }
  });

  it('limits creation of public sessions per IP', async () => {
    const app = await makeApp({ DEMO_ENABLED: '1', RATE_LIMIT_SCALE: '1' });
    try {
      for (let i = 0; i < 20; i++) assert.equal((await app.newClient().post('/api/auth/demo', {})).status, 200);
      const limited = await app.newClient().post('/api/auth/demo', {});
      assert.equal(limited.status, 429);
      assert.ok(limited.headers.get('retry-after'));
    } finally { await app.close(); }
  });
});
