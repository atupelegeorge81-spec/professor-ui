'use strict';
// One repository suite, run against every database driver that can run here:
//   sqlite in memory, sqlite on disk, and PostgreSQL when TEST_DATABASE_URL is set and the `pg` package is installed.
// PostgreSQL is reported as SKIPPED otherwise. It has never been run in the build environment (no server, no registry).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../server/config');
const dbFactory = require('../server/db');
const { migrate, status } = require('../server/db/migrate');
const createRepos = require('../server/repos');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pui-db-'));
const mkcfg = (url) => build({ __noEnvFile: true, NODE_ENV: 'test', DATABASE_URL: url, DATA_DIR: path.join(tmp, 'data'), SESSION_SECRET: 'x'.repeat(40) });

const drivers = [
  { name: 'sqlite :memory:', url: ':memory:' },
  { name: 'sqlite file', url: `sqlite:${path.join(tmp, 'repo-test.db')}` },
];
let pgSkip = false;
if (!process.env.TEST_DATABASE_URL) pgSkip = 'set TEST_DATABASE_URL=postgres://... and install `pg` to run the suite on PostgreSQL';
else { try { require('pg'); } catch { pgSkip = 'TEST_DATABASE_URL is set but the `pg` package is not installed (npm i pg)'; } }
drivers.push({ name: 'postgres', url: process.env.TEST_DATABASE_URL || 'postgres://unset', skip: pgSkip });

let n = 0; const uniq = (p = 'x') => `${p}${Date.now().toString(36)}${++n}`;

for (const d of drivers) {
  describe(`repositories: ${d.name}`, { skip: d.skip || false }, () => {
    let db, repos;
    before(async () => {
      db = dbFactory.create(mkcfg(d.url));
      if (db.dialect === 'postgres') await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
      await migrate(db); repos = createRepos(db);
    });
    after(async () => { if (db) await db.close(); });

    const mkUser = (over = {}) => repos.users.create({ email: `${uniq('u')}@Test.dev`, name: 'Repo User', passwordHash: 'h', ...over });
    const mkAsset = (over = {}) => repos.assets.create({ slug: uniq('a'), title: 'Asset', category: 'websites', tags: ['alpha', 'beta'], techStack: ['React'], price: 1000, status: 'published', ...over });

    it('migrations are recorded, idempotent and reported by status()', async () => {
      const again = await migrate(db); assert.deepEqual(again.applied, []);
      const st = await status(db); assert.ok(st.length >= 1 && st.every((m) => m.applied));
    });

    it('adapter contract: all/get/run/exec/tx/ping; placeholders and booleans', async () => {
      assert.equal(await db.ping(), true);
      assert.equal((await db.get('SELECT ? AS v', ['a'])).v, 'a');
      assert.equal((await db.get('SELECT ? AS v', [null])).v, null);
      assert.equal((await db.get('SELECT ? AS v', [undefined])).v, null);
      assert.equal(await db.get('SELECT 1 AS x WHERE 1 = 0'), undefined);
    });

    it('transactions commit on success and roll back on error, including nested repo-style calls', async () => {
      const email = `${uniq('tx')}@test.dev`;
      await assert.rejects(() => db.tx(async (t) => {
        await t.run('INSERT INTO users (id,email,name,role,email_verified,status,is_demo,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)', [uniq('id'), email, 'T', 'member', 0, 'active', 0, 'now', 'now']);
        throw new Error('boom');
      }), /boom/);
      assert.equal(await repos.users.byEmail(email), undefined);
      await db.tx(async (t) => { await t.run('INSERT INTO users (id,email,name,role,email_verified,status,is_demo,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)', [uniq('id'), email, 'T', 'member', 0, 'active', 0, 'now', 'now']); });
      assert.ok(await repos.users.byEmail(email));
    });

    it('users: create lowercases email, unique email, update, list/search, counts, delete', async () => {
      const u = await mkUser({ name: 'Zed Findable' });
      assert.equal(u.email, u.email.toLowerCase()); assert.equal(u.email_verified, 0); assert.equal(u.role, 'member');
      await assert.rejects(() => repos.users.create({ email: u.email.toUpperCase(), name: 'dup' }));
      const up = await repos.users.update(u.id, { email_verified: 1, name: 'Zed Renamed' });
      assert.equal(up.email_verified, 1); assert.equal(up.name, 'Zed Renamed');
      assert.equal((await repos.users.byEmail(u.email.toUpperCase())).id, u.id);
      const found = await repos.users.list({ q: 'zed renamed' }); assert.equal(found.total, 1);
      assert.ok((await repos.users.counts()).total >= 1);
      assert.equal(await repos.users.hasAdmin(), false);
      await repos.users.delete(u.id); assert.equal(await repos.users.byId(u.id), undefined);
    });

    it('sessions and codes', async () => {
      const u = await mkUser();
      await repos.sessions.create({ id: 'sid-' + uniq(), userId: u.id, expiresAt: new Date(Date.now() + 1e5).toISOString() });
      await repos.sessions.create({ id: 'old-' + uniq(), userId: u.id, expiresAt: new Date(Date.now() - 1e5).toISOString() });
      assert.equal(await repos.sessions.countForUser(u.id), 2);
      await repos.sessions.purgeExpired(); assert.equal(await repos.sessions.countForUser(u.id), 1);
      await repos.sessions.deleteForUser(u.id); assert.equal(await repos.sessions.countForUser(u.id), 0);
      const c1 = await repos.codes.create({ userId: u.id, purpose: 'verify', codeHash: 'h1', expiresAt: new Date(Date.now() + 1e5).toISOString() });
      await new Promise((r) => setTimeout(r, 5));
      const c2 = await repos.codes.create({ userId: u.id, purpose: 'verify', codeHash: 'h2', expiresAt: new Date(Date.now() + 1e5).toISOString() });
      assert.equal((await repos.codes.latest(u.id, 'verify')).id, c2);
      await repos.codes.addAttempt(c2); await repos.codes.addAttempt(c2);
      assert.equal(Number((await repos.codes.latest(u.id, 'verify')).attempts), 2);
      await repos.codes.invalidateAll(u.id, 'verify'); assert.ok((await repos.codes.latest(u.id, 'verify')).consumed_at);
      await repos.codes.setResetToken(c1, 'th', new Date(Date.now() + 1e5).toISOString());
      assert.equal((await repos.codes.byResetTokenHash('th')).id, c1);
      await repos.codes.clearResetToken(c1); assert.equal(await repos.codes.byResetTokenHash('th'), undefined);
      await repos.users.delete(u.id);
      assert.equal(await repos.codes.latest(u.id, 'verify'), undefined, 'codes cascade with the user');
    });

    it('assets: JSON fields, slug uniqueness, filters, search, sort, paging, counts', async () => {
      const tag = uniq('tg');
      const a = await mkAsset({ title: 'Searchable Dashboard', category: 'dashboards', tags: [tag, 'x'], price: 2000 });
      const b = await mkAsset({ title: 'Free Thing', category: 'dashboards', isFree: true, price: 999, tags: [tag] });
      const c = await mkAsset({ title: 'Hidden', status: 'draft', tags: [tag] });
      assert.deepEqual(a.tags, [tag, 'x']); assert.deepEqual(a.techStack, ['React']); assert.equal(b.isFree, true); assert.equal(b.price, 0, 'free items are stored with price 0');
      await assert.rejects(() => repos.assets.create({ slug: a.slug, title: 'dup', category: 'websites' }));
      assert.equal(await repos.assets.slugExists(a.slug), true); assert.equal(await repos.assets.slugExists(a.slug, a.id), false);
      const pub = await repos.assets.list({ status: 'published', tag }); assert.equal(pub.total, 2);
      assert.equal((await repos.assets.list({ tag })).total, 3);
      assert.equal((await repos.assets.list({ status: 'published', tag, free: true })).total, 1);
      assert.equal((await repos.assets.list({ status: 'published', tag, free: false })).total, 1);
      assert.equal((await repos.assets.list({ q: 'searchable' })).total, 1);
      assert.equal((await repos.assets.list({ q: tag })).total, 3, 'search covers tags');
      assert.deepEqual((await repos.assets.list({ tag, status: 'published', sort: 'price-desc' })).rows.map((r) => r.id), [a.id, b.id]);
      assert.equal((await repos.assets.list({ tag, limit: 1, offset: 1, sort: 'title' })).rows.length, 1);
      assert.equal((await repos.assets.list({ ids: [] })).total, 0);
      const up = await repos.assets.update(a.id, { price: 3500, tags: ['new'], is_free: false }); assert.equal(up.price, 3500); assert.deepEqual(up.tags, ['new']);
      assert.ok((await repos.assets.categoryCounts()).length >= 1);
      await repos.assets.delete(c.id); assert.equal(await repos.assets.byId(c.id), undefined);
    });

    it('asset files: add, latest, by key, delete by kind; cascade on asset delete', async () => {
      const a = await mkAsset();
      await repos.assets.addFile({ assetId: a.id, kind: 'code', storageKey: `private/code/${a.id}/1.zip`, filename: '1.zip', size: 10, mime: 'application/zip', sha256: 'aa' });
      await new Promise((r) => setTimeout(r, 5));
      await repos.assets.addFile({ assetId: a.id, kind: 'code', storageKey: `private/code/${a.id}/2.zip`, filename: '2.zip', size: 20, mime: 'application/zip', sha256: 'bb' });
      await repos.assets.addFile({ assetId: a.id, kind: 'cover', storageKey: `public/covers/${a.id}/c.png`, filename: 'c.png', size: 5, mime: 'image/png' });
      assert.equal((await repos.assets.latestFile(a.id, 'code')).filename, '2.zip');
      assert.equal((await repos.assets.filesFor(a.id)).length, 3); assert.equal((await repos.assets.filesFor(a.id, 'cover')).length, 1);
      assert.equal((await repos.assets.fileByKey(`private/code/${a.id}/1.zip`)).sha256, 'aa');
      await repos.assets.deleteFileRows(a.id, 'code'); assert.equal((await repos.assets.filesFor(a.id)).length, 1);
      await repos.assets.delete(a.id); assert.equal((await repos.assets.filesFor(a.id)).length, 0);
    });

    it('orders: create, unique number, transition is compare-and-set, totals, per-asset, best sellers', async () => {
      const u = await mkUser(); const a = await mkAsset({ title: 'Seller' });
      const mk = (amount) => repos.orders.create({ userId: u.id, customerEmail: u.email, customerName: u.name, assetId: a.id, assetTitle: a.title, amount, currency: 'TZS', provider: 'mock' });
      const o1 = await mk(5000); const o2 = await mk(7000);
      assert.notEqual(o1.number, o2.number); assert.equal(o1.status, 'pending'); assert.equal(o1.assetSlug, a.slug);
      assert.equal(await repos.orders.transition(o1.id, ['pending'], { status: 'paid', paid_at: new Date().toISOString() }), true);
      assert.equal(await repos.orders.transition(o1.id, ['pending'], { status: 'failed' }), false, 'second transition from pending does nothing');
      assert.equal((await repos.orders.byId(o1.id)).status, 'paid');
      await repos.orders.transition(o2.id, ['pending'], { status: 'paid', paid_at: new Date().toISOString() });
      await repos.orders.transition(o2.id, ['paid'], { status: 'refunded', refunded_at: new Date().toISOString() });
      const per = await repos.orders.perAsset(a.id); assert.equal(Number(per.sales), 1); assert.equal(Number(per.revenue), 5000);
      assert.ok((await repos.orders.bestSellers(50)).some((b) => b.title === 'Seller' || b.assetTitle === 'Seller' || b.id === a.id));
      assert.equal((await repos.orders.listForUser(u.id)).length, 2);
      assert.equal((await repos.orders.list({ status: 'refunded', q: u.email })).total, 1);
      const t = await repos.orders.totals(); assert.ok(Number(t.revenue) >= 5000 && Number(t.refundedCount) >= 1);
      const days = await repos.orders.revenueByDay(new Date(Date.now() - 86400e3).toISOString()); assert.ok(days.length >= 1);
      await repos.users.delete(u.id);
      const kept = await repos.orders.byId(o1.id); assert.ok(kept, 'orders outlive the user'); assert.equal(kept.userId, null); assert.equal(kept.customerEmail, u.email);
    });

    it('entitlements: grant, no duplicate, revoke, reactivate, by order, free count', async () => {
      const u = await mkUser(); const a = await mkAsset();
      const before = await repos.entitlements.freeGets();
      assert.deepEqual(await repos.entitlements.grant({ userId: u.id, assetId: a.id, source: 'free' }), { created: true, reactivated: false });
      assert.deepEqual(await repos.entitlements.grant({ userId: u.id, assetId: a.id, source: 'free' }), { created: false, reactivated: false });
      assert.equal(await repos.entitlements.has(u.id, a.id), true); assert.equal(await repos.entitlements.freeGets(), before + 1);
      assert.equal(await repos.entitlements.revoke(u.id, a.id), true); assert.equal(await repos.entitlements.has(u.id, a.id), false);
      assert.equal(await repos.entitlements.revoke(u.id, a.id), false);
      assert.equal((await repos.entitlements.grant({ userId: u.id, assetId: a.id, source: 'admin' })).reactivated, true);
      assert.equal((await repos.entitlements.forAsset(a.id)).length, 1); assert.deepEqual(await repos.entitlements.idsForUser(u.id), [a.id]);
      const o = await repos.orders.create({ userId: u.id, customerEmail: u.email, customerName: 'n', assetId: a.id, assetTitle: 't', amount: 1, currency: 'TZS', provider: 'mock' });
      await repos.entitlements.revoke(u.id, a.id); await repos.entitlements.grant({ userId: u.id, assetId: a.id, source: 'purchase', orderId: o.id });
      await repos.entitlements.revokeByOrder(o.id); assert.equal(await repos.entitlements.has(u.id, a.id), false);
    });

    it('reviews: upsert keeps one per user, aggregates ignore hidden, status changes', async () => {
      const a = await mkAsset(); const u1 = await mkUser(); const u2 = await mkUser();
      const r1 = await repos.reviews.upsert({ assetId: a.id, userId: u1.id, authorName: 'A', rating: 5, body: 'First review text' });
      await repos.reviews.upsert({ assetId: a.id, userId: u1.id, authorName: 'A', rating: 3, body: 'Edited review text' });
      const r2 = await repos.reviews.upsert({ assetId: a.id, userId: u2.id, authorName: 'B', rating: 5, body: 'Second review text' });
      assert.equal((await repos.reviews.listForAsset(a.id)).length, 2);
      let x = await repos.assets.byId(a.id); assert.equal(x.ratingCount, 2); assert.equal(x.ratingAvg, 4);
      await repos.reviews.setStatus(r2.id, 'hidden');
      x = await repos.assets.byId(a.id); assert.equal(x.ratingCount, 1); assert.equal(x.ratingAvg, 3);
      assert.equal((await repos.reviews.list({ status: 'hidden' })).total >= 1, true);
      await repos.reviews.delete(r1.id); assert.equal((await repos.reviews.listForAsset(a.id)).length, 0);
    });

    it('saves, downloads, settings, payment events, rate limits, mailbox', async () => {
      const u = await mkUser(); const a = await mkAsset();
      await repos.saves.add(u.id, a.id); await repos.saves.add(u.id, a.id);
      assert.deepEqual(await repos.saves.idsForUser(u.id), [a.id]); assert.equal(await repos.saves.has(u.id, a.id), true);
      await repos.saves.remove(u.id, a.id); assert.equal(await repos.saves.has(u.id, a.id), false);
      await repos.downloads.record({ userId: u.id, assetId: a.id, ip: '1.2.3.4' }); await repos.downloads.record({ userId: u.id, assetId: a.id });
      assert.equal(await repos.downloads.countForAsset(a.id), 2);
      const k = uniq('set'); assert.equal(await repos.settings.get(k, 'dflt'), 'dflt');
      await repos.settings.set(k, 'one'); await repos.settings.set(k, 'two'); assert.equal(await repos.settings.get(k), 'two'); assert.equal((await repos.settings.all())[k], 'two');
      await repos.settings.delete(k); assert.equal(await repos.settings.get(k), null);
      const ev = uniq('evt'); assert.equal(await repos.paymentEvents.record(ev, 'payment.succeeded', 'N1'), true); assert.equal(await repos.paymentEvents.record(ev, 'payment.succeeded', 'N1'), false);
      await repos.paymentEvents.forget(ev); assert.equal(await repos.paymentEvents.record(ev, 'x', 'N1'), true);
      const rk = uniq('rl'); assert.equal((await repos.rateLimits.hit(rk, 60000)).count, 1); assert.equal((await repos.rateLimits.hit(rk, 60000)).count, 2);
      const short = uniq('rs'); await repos.rateLimits.hit(short, 5); await new Promise((r) => setTimeout(r, 15)); assert.equal((await repos.rateLimits.hit(short, 60000)).count, 1, 'window rolls over');
      await repos.mailbox.add({ to: 'a@b.c', subject: 'S', html: '<b>h</b>', text: 't' }); assert.equal((await repos.mailbox.list(1))[0].to, 'a@b.c');
    });

    it('demo data can be removed without touching real data', async () => {
      const real = await mkAsset({ title: 'Real' }); const demo = await mkAsset({ title: 'Demo', isDemo: true });
      const du = await mkUser({ isDemo: true }); const ru = await mkUser();
      await repos.entitlements.grant({ userId: du.id, assetId: demo.id, source: 'free', isDemo: true });
      await repos.entitlements.grant({ userId: ru.id, assetId: real.id, source: 'free' });
      await repos.reviews.upsert({ assetId: demo.id, userId: du.id, authorName: 'D', rating: 4, body: 'demo review body', isDemo: true });
      await repos.downloads.record({ userId: du.id, assetId: demo.id, isDemo: true });
      await repos.downloads.deleteDemo(); await repos.entitlements.deleteDemo(); await repos.reviews.deleteDemo(); await repos.orders.deleteDemo(); await repos.users.deleteDemo(); await repos.assets.deleteDemo();
      assert.equal(await repos.assets.byId(demo.id), undefined); assert.equal(await repos.users.byId(du.id), undefined);
      assert.ok(await repos.assets.byId(real.id)); assert.ok(await repos.users.byId(ru.id)); assert.equal(await repos.entitlements.has(ru.id, real.id), true);
    });
  });
}

after(() => fs.rmSync(tmp, { recursive: true, force: true }));
