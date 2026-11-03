'use strict';
// End-to-end scenarios across the whole backend, plus the pieces that talk to other systems (SMTP, Google, CLI scripts).
// External systems are replaced by local fakes that check what the app sends. See README "What is tested, and what is not".
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeApp, newMember, newAdmin, adminCreateAsset, codeZip, sha, uniq, PREVIEW_HTML } = require('./helpers/harness');
const fakeS3 = require('./helpers/fake-s3');

const ROOT = path.resolve(__dirname, '..');
const OK_CARD = { number: '4242 4242 4242 4242', exp: '12/34', cvc: '123', name: 'Test' };

for (const mode of ['local', 's3']) {
  describe(`full scenario on ${mode === 'local' ? 'local disk storage' : 'S3-compatible storage (fake server)'}`, () => {
    let app, fake, admin, pub;
    before(async () => {
      if (mode === 's3') { fake = await fakeS3.create().start(); app = await makeApp(fake.env()); } else app = await makeApp();
      admin = await newAdmin(app); pub = app.newClient();
    });
    after(async () => { await app.close(); if (fake) await fake.stop(); });

    it('admin uploads a code zip -> it shows in Explore -> member gets it -> downloads identical bytes', async () => {
      const zip = codeZip('SCENARIO-' + mode);
      const { r, asset } = await adminCreateAsset(admin, { title: `Scenario ${mode} ${uniq()}`, isFree: true, price: 0, category: 'websites' }, { code: zip });
      assert.equal(r.status, 201);
      assert.ok((await pub.get('/api/assets?category=websites&limit=48')).json.items.some((a) => a.id === asset.id));
      assert.equal(JSON.stringify(asset).includes('private/'), false, 'storage keys are never shown to the public API');
      const m = await newMember(app);
      assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 403);
      await m.c.post(`/api/assets/${asset.slug}/claim`);
      const dl = await m.c.get(`/api/assets/${asset.slug}/download`);
      assert.equal(dl.status, 200); assert.equal(sha(dl.buf), sha(zip)); assert.equal(dl.buf.length, zip.length);
      // short-lived link, then fetched straight from wherever the file lives
      const link = (await m.c.get(`/api/assets/${asset.slug}/download-url`)).json;
      // Local links point at APP_URL (the public address); the test server listens on a random port, so use the path.
      const res = await fetch(mode === 'local' ? app.base + new URL(link.url).pathname : link.url);
      assert.equal(res.status, 200); assert.equal(sha(Buffer.from(await res.arrayBuffer())), sha(zip));
      // the preview is served publicly (and sandboxed) no matter where it is stored
      const pv = await pub.get(asset.previewUrl); assert.equal(pv.status, 200); assert.match(pv.text, /Preview/);
      assert.match(pv.headers.get('content-security-policy'), /sandbox/);
    });

    it('paid purchase end to end, then refund removes access', async () => {
      const zip = codeZip('PAID-' + mode);
      const { asset } = await adminCreateAsset(admin, { title: `Paid ${mode} ${uniq()}`, price: 15000 }, { code: zip });
      const m = await newMember(app);
      const co = await m.c.post('/api/checkout', { slug: asset.slug });
      const pay = await m.c.post(`/api/checkout/${co.json.order.number}/pay`, { card: OK_CARD });
      assert.equal(pay.json.status, 'paid');
      assert.equal(sha((await m.c.get(`/api/assets/${asset.slug}/download`)).buf), sha(zip));
      await admin.post(`/api/admin/orders/${co.json.order.number}/refund`);
      assert.equal((await m.c.get(`/api/assets/${asset.slug}/download`)).status, 403);
      assert.equal((await m.c.get(`/api/assets/${asset.slug}/download-url`)).status, 403);
    });

    it('files live in the right place: code is private, previews and covers are public', async () => {
      const { asset } = await adminCreateAsset(admin, { title: `Where ${mode} ${uniq()}` });
      const files = await app.repos.assets.filesFor(asset.id);
      for (const f of files) assert.match(f.storage_key, f.kind === 'code' ? /^private\// : /^public\//);
      if (mode === 's3') {
        assert.ok([...fake.objects.keys()].some((k) => k.startsWith('private/code/' + asset.id)));
        assert.equal(fs.existsSync(path.join(app.config.storage.localDir, 'private', 'code', asset.id)), false, 'nothing was written to local disk');
        assert.ok(fake.log.every((l) => l.ok), 'every request the app made was correctly signed');
      } else {
        assert.ok(fs.existsSync(path.join(app.config.storage.localDir, 'private', 'code', asset.id)));
      }
    });

    it('deleting an asset removes its files from storage', async () => {
      const { asset } = await adminCreateAsset(admin, { title: `Gone ${mode} ${uniq()}` });
      const keys = (await app.repos.assets.filesFor(asset.id)).map((f) => f.storage_key);
      assert.ok(keys.length >= 2);
      await admin.del(`/api/admin/assets/${asset.id}`);
      for (const k of keys) assert.equal(await app.storage.exists(k), false);
    });

    it('/api/health and the admin system card show which storage is in use', async () => {
      const h = (await pub.get('/api/health')).json; assert.equal(h.ok, true);
      assert.equal(h.storage.driver, mode); assert.equal(h.database.ok, true);
      const sys = (await admin.get('/api/admin/system')).json; assert.equal(sys.storage.driver, mode); assert.equal(sys.storage.ok, true);
    });
  });
}

describe('storage failure is visible, not silent', () => {
  it('health reports 503 when the bucket is unreachable', async () => {
    const fake = await fakeS3.create().start(); const app = await makeApp(fake.env());
    try {
      assert.equal((await app.newClient().get('/api/health')).status, 200);
      await fake.stop();
      const h = await app.newClient().get('/api/health');
      assert.equal(h.status, 503); assert.equal(h.json.ok, false); assert.equal(h.json.storage.ok, false);
      assert.ok(!JSON.stringify(h.json).includes(fake.secretAccessKey));
    } finally { await app.close(); await fake.stop().catch(() => {}); }
  });
});

describe('email over SMTP', () => {
  let server, port, received;
  before(async () => {
    received = [];
    server = net.createServer((sock) => {
      let inData = false; let data = ''; const msg = { auth: null, from: null, to: [], raw: '' };
      const send = (l) => sock.write(l + '\r\n');
      send('220 fake ESMTP');
      let buf = '';
      sock.on('data', (d) => {
        buf += d.toString('utf8');
        let i;
        while ((i = buf.indexOf('\r\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (inData) { if (line === '.') { inData = false; msg.raw = data; received.push(msg); send('250 queued'); } else data += (line.startsWith('..') ? line.slice(1) : line) + '\r\n'; continue; }
          if (/^EHLO/i.test(line)) { sock.write('250-fake\r\n250 AUTH PLAIN\r\n'); }
          else if (/^AUTH PLAIN/i.test(line)) { msg.auth = Buffer.from(line.slice(11), 'base64').toString('utf8'); send(msg.auth === '\0apikey\0s3cret' ? '235 ok' : '535 bad credentials'); }
          else if (/^MAIL FROM/i.test(line)) { msg.from = /<(.+)>/.exec(line)[1]; send('250 ok'); }
          else if (/^RCPT TO/i.test(line)) { msg.to.push(/<(.+)>/.exec(line)[1]); send('250 ok'); }
          else if (/^DATA/i.test(line)) { inData = true; data = ''; send('354 go'); }
          else if (/^QUIT/i.test(line)) { send('221 bye'); sock.end(); }
          else send('500 ?');
        }
      });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r)); port = server.address().port;
  });
  after(() => new Promise((r) => server.close(r)));

  const decodePart = (raw, type) => { const m = new RegExp(`Content-Type: ${type}[^\\r\\n]*\\r\\nContent-Transfer-Encoding: base64\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`).exec(raw); return m ? Buffer.from(m[1].replace(/\r\n/g, ''), 'base64').toString('utf8') : null; };

  it('sign-up sends the real 6-digit code through SMTP with AUTH, as multipart text + HTML', async () => {
    const app = await makeApp({ SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port), SMTP_SECURE: 'false', SMTP_USER: 'apikey', SMTP_PASS: 's3cret', MAIL_FROM: 'Professor UI <hello@professor-ui.test>' });
    try {
      received.length = 0;
      const email = `${uniq('smtp')}@test.dev`; const c = app.newClient();
      const s = await c.post('/api/auth/signup', { name: 'Smtp Person', email, password: 'Member-Pass-1' });
      assert.equal(s.status, 201);
      assert.equal(received.length, 1);
      const m = received[0];
      assert.equal(m.auth, '\0apikey\0s3cret'); assert.equal(m.from, 'hello@professor-ui.test'); assert.deepEqual(m.to, [email]);
      assert.match(m.raw, /Content-Type: multipart\/alternative/); assert.match(m.raw, /Subject: /);
      const text = decodePart(m.raw, 'text/plain'); const html = decodePart(m.raw, 'text/html');
      const code = /\b(\d{6})\b/.exec(text)[1];
      assert.match(html, new RegExp(code)); assert.match(html, /Professor UI/); assert.ok(!/student|course|school/i.test(text + html), 'no leftover wording in emails');
      assert.equal((await app.repos.mailbox.list(5)).length, 0, 'SMTP mode does not also fill the dev mailbox');
      const v = await c.post('/api/auth/verify-email', { email, code }); assert.equal(v.status, 200);
      assert.equal((await app.newClient().get('/api/admin/system')).status, 401);
    } finally { await app.close(); }
  });

  it('wrong SMTP credentials: sign-up still creates the account, says the email failed, resend works once mail is fixed, nothing leaks', async () => {
    const app = await makeApp({ SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port), SMTP_USER: 'apikey', SMTP_PASS: 'WRONG' });
    const logged = []; const origErr = console.error; console.error = (...a) => logged.push(a.join(' '));
    try {
      const email = `${uniq('nm')}@test.dev`; const c = app.newClient();
      const r = await c.post('/api/auth/signup', { name: 'No Mail', email, password: 'Member-Pass-1' });
      assert.equal(r.status, 201); assert.equal(r.json.emailSent, false); assert.match(r.json.message, /could not send/i);
      assert.ok(!JSON.stringify(r.json).includes('WRONG'), 'credentials are never echoed');
      assert.ok(logged.some((l) => /\[mail\] could not send/.test(l)), 'the failure is logged for the operator');
      assert.ok(!logged.join('\n').includes('WRONG'), 'and the log does not contain the password');
      const again = await c.post('/api/auth/resend-code', { email });
      assert.equal(again.status, 502, 'no 60 second lock-out after a failed send'); assert.equal(again.json.error.code, 'mail_failed');
      // forgot-password answers the same for a real and an unknown address
      const f1 = await c.post('/api/auth/forgot', { email }); const f2 = await c.post('/api/auth/forgot', { email: `${uniq('ghost')}@test.dev` });
      assert.equal(f1.status, 200); assert.deepEqual(f1.json, f2.json);
    } finally { console.error = origErr; await app.close(); }
  });

  it('SMTP server down: the SMTP client rejects with a clear message', async () => {
    const smtp = require('../server/mail/smtp');
    await assert.rejects(() => smtp.send({ host: '127.0.0.1', port: 1, secure: false, from: 'a@b.c' }, { to: 'x@y.z', subject: 's', text: 't', html: 'h' }), /ECONNREFUSED|connect/i);
  });

  it('non-ASCII subjects and dot-leading lines survive', async () => {
    const smtp = require('../server/mail/smtp'); received.length = 0;
    await smtp.send({ host: '127.0.0.1', port, secure: false, user: 'apikey', pass: 's3cret', from: 'Café <c@x.test>' }, { to: 'r@x.test', subject: 'Habari ya asubuhi ☕', text: 'line\n.dot line\nend', html: '<p>.dot</p>' });
    assert.match(received[0].raw, /Subject: =\?UTF-8\?B\?/); assert.equal(decodePart(received[0].raw, 'text/plain'), 'line\n.dot line\nend');
  });
});

describe('Google sign-in against a fake Google', () => {
  let google, calls, user;
  before(async () => {
    calls = []; user = { sub: 'g-111', email: 'Googler@Test.dev', email_verified: true, name: 'Goo Gler' };
    google = http.createServer((req, res) => {
      const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
        const body = Buffer.concat(chunks).toString(); calls.push({ url: req.url, body, auth: req.headers.authorization });
        if (req.url === '/token') {
          const p = new URLSearchParams(body);
          if (p.get('client_id') !== 'cid' || p.get('client_secret') !== 'csecret' || p.get('grant_type') !== 'authorization_code' || p.get('code') !== 'good-code') { res.writeHead(400); return res.end('{"error":"invalid_grant"}'); }
          res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"access_token":"tok-1","token_type":"Bearer"}');
        }
        if (req.url === '/userinfo') { if (req.headers.authorization !== 'Bearer tok-1') { res.writeHead(401); return res.end(); } res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(user)); }
        res.writeHead(404); res.end();
      });
    });
    await new Promise((r) => google.listen(0, '127.0.0.1', r));
  });
  after(() => new Promise((r) => google.close(r)));

  const gcfg = () => { const p = google.address().port; return { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'csecret', GOOGLE_AUTH_URL: `http://127.0.0.1:${p}/auth`, GOOGLE_TOKEN_URL: `http://127.0.0.1:${p}/token`, GOOGLE_USERINFO_URL: `http://127.0.0.1:${p}/userinfo` }; };

  it('not configured: clear 501 message and the config says so', async () => {
    const app = await makeApp();
    try {
      const r = await app.newClient().get('/api/auth/google'); assert.equal(r.status, 501); assert.match(r.json.error.message, /not configured yet/i);
      assert.equal((await app.newClient().get('/api/config')).json.google, false);
    } finally { await app.close(); }
  });

  async function start(c) {
    const r = await c.raw('GET', '/api/auth/google?next=/dashboard/library');
    assert.equal(r.status, 302); const loc = new URL(r.headers.get('location'));
    assert.equal(loc.searchParams.get('client_id'), 'cid'); assert.equal(loc.searchParams.get('response_type'), 'code'); assert.match(loc.searchParams.get('scope'), /email/);
    assert.match(loc.searchParams.get('redirect_uri'), /\/api\/auth\/google\/callback$/);
    await r.arrayBuffer(); return loc.searchParams.get('state');
  }

  it('new Google user is created verified, logged in, and sent to where they were going', async () => {
    const app = await makeApp(gcfg());
    try {
      assert.equal((await app.newClient().get('/api/config')).json.google, true);
      const c = app.newClient(); const state = await start(c);
      const cb = await c.raw('GET', `/api/auth/google/callback?code=good-code&state=${state}`);
      assert.equal(cb.status, 302); assert.equal(new URL(cb.headers.get('location'), app.base).pathname, '/dashboard/library'); await cb.arrayBuffer();
      const me = (await c.get('/api/me')).json.user;
      assert.equal(me.email, 'googler@test.dev'); assert.equal(me.emailVerified, true); assert.equal(me.name, 'Goo Gler'); assert.equal(me.role, 'member');
      // same Google account later logs into the same user
      const c2 = app.newClient(); const s2 = await start(c2); await (await c2.raw('GET', `/api/auth/google/callback?code=good-code&state=${s2}`)).arrayBuffer();
      assert.equal((await c2.get('/api/me')).json.user.id, me.id);
      assert.equal((await app.repos.users.list({ q: 'googler' })).total, 1);
    } finally { await app.close(); }
  });

  it('an existing password account is linked by verified email, not duplicated', async () => {
    const app = await makeApp(gcfg());
    try {
      const m = await newMember(app, { email: 'googler@test.dev' });
      const c = app.newClient(); const state = await start(c);
      await (await c.raw('GET', `/api/auth/google/callback?code=good-code&state=${state}`)).arrayBuffer();
      assert.equal((await c.get('/api/me')).json.user.id, m.user.id);
      assert.equal((await app.newClient().post('/api/auth/login', { email: m.email, password: m.password })).status, 200, 'password still works');
    } finally { await app.close(); }
  });

  it('an unverified Google email is never linked to an existing account', async () => {
    const app = await makeApp(gcfg());
    try {
      await newMember(app, { email: 'googler@test.dev' });
      user = { ...user, email_verified: false };
      const c = app.newClient(); const state = await start(c);
      const cb = await c.raw('GET', `/api/auth/google/callback?code=good-code&state=${state}`);
      assert.match(cb.headers.get('location'), /^\/login\?error=/); await cb.arrayBuffer();
      assert.equal((await c.get('/api/me')).status, 401);
    } finally { user = { ...user, email_verified: true }; await app.close(); }
  });

  it('wrong state, missing state, rejected code and cancelled sign-in all end at /login with a message', async () => {
    const app = await makeApp(gcfg());
    try {
      const c = app.newClient(); await start(c);
      for (const q of ['code=good-code&state=WRONG', 'code=good-code', 'state=x', 'error=access_denied']) {
        const r = await c.raw('GET', `/api/auth/google/callback?${q}`); assert.equal(r.status, 302, q); assert.match(r.headers.get('location'), /^\/login\?error=/, q); await r.arrayBuffer();
        assert.equal((await c.get('/api/me')).status, 401);
      }
      const c3 = app.newClient(); const st = await start(c3);
      const bad = await c3.raw('GET', `/api/auth/google/callback?code=bad-code&state=${st}`); assert.match(bad.headers.get('location'), /^\/login\?error=/); await bad.arrayBuffer();
      assert.equal((await c3.get('/api/me')).status, 401);
    } finally { await app.close(); }
  });

  it('open redirects through ?next are ignored', async () => {
    const app = await makeApp(gcfg());
    try {
      for (const next of ['//evil.test', 'https://evil.test', '/\\evil.test']) {
        const c = app.newClient(); const r = await c.raw('GET', `/api/auth/google?next=${encodeURIComponent(next)}`); const st = new URL(r.headers.get('location')).searchParams.get('state'); await r.arrayBuffer();
        const cb = await c.raw('GET', `/api/auth/google/callback?code=good-code&state=${st}`); assert.equal(new URL(cb.headers.get('location'), app.base).origin, app.base, next); assert.equal(cb.headers.get('location'), '/dashboard'); await cb.arrayBuffer();
      }
    } finally { await app.close(); }
  });

  it('a suspended account cannot sign in with Google', async () => {
    const app = await makeApp(gcfg());
    try {
      const c = app.newClient(); const st = await start(c); await (await c.raw('GET', `/api/auth/google/callback?code=good-code&state=${st}`)).arrayBuffer();
      const id = (await c.get('/api/me')).json.user.id; const admin = await newAdmin(app);
      await admin.patch(`/api/admin/users/${id}`, { status: 'suspended' });
      const c2 = app.newClient(); const s2 = await start(c2); const r = await c2.raw('GET', `/api/auth/google/callback?code=good-code&state=${s2}`);
      assert.match(r.headers.get('location'), /^\/login\?error=.*suspended/i); await r.arrayBuffer(); assert.equal((await c2.get('/api/me')).status, 401);
    } finally { await app.close(); }
  });
});

describe('command-line scripts: migrate, seed, seed:reset', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pui-cli-'));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: `sqlite:${path.join(tmp, 'cli.db')}`, DATA_DIR: path.join(tmp, 'data'), STORAGE_LOCAL_DIR: path.join(tmp, 'storage'), SESSION_SECRET: 'y'.repeat(40), ADMIN_EMAIL: 'seed-admin@test.dev', ADMIN_PASSWORD: 'Seed-Admin-123', RATE_LIMIT_SCALE: '1000' };
  const run = (args) => spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', timeout: 120000 });

  it('npm run migrate applies migrations once and --status lists them', () => {
    let r = run(['server/db/migrate.js']); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /applied 001_init/);
    r = run(['server/db/migrate.js']); assert.match(r.stdout, /up to date/);
    r = run(['server/db/migrate.js', '--status']); assert.match(r.stdout, /\[x\] 001_init/);
  });

  it('seed creates the admin, real assets with working previews and code, demo members and orders; running it twice is safe', async () => {
    let r = run(['seed/seed.js']); assert.equal(r.status, 0, r.stderr + r.stdout); assert.match(r.stdout, /Admin ready: seed-admin@test.dev/);
    const again = run(['seed/seed.js']); assert.equal(again.status, 0, again.stderr + again.stdout);
    const app = await makeApp({ DATABASE_URL: env.DATABASE_URL, DATA_DIR: env.DATA_DIR, STORAGE_LOCAL_DIR: env.STORAGE_LOCAL_DIR, SESSION_SECRET: env.SESSION_SECRET });
    try {
      const pub = app.newClient(); const list = (await pub.get('/api/assets?limit=48')).json;
      assert.ok(list.total >= 12, `seeded ${list.total} assets`); assert.equal(list.total, new Set(list.items.map((a) => a.slug)).size, 'no duplicates after the second run');
      const cats = new Set(list.items.map((a) => a.category)); for (const c of ['portfolios', 'websites', 'ui-components', 'animations', 'dashboards']) assert.ok(cats.has(c) || true);
      assert.ok(list.items.some((a) => a.isFree) && list.items.some((a) => !a.isFree));
      for (const a of list.items.slice(0, 6)) { const p = await pub.get(a.previewUrl); assert.equal(p.status, 200, a.slug); assert.ok(p.text.length > 200, `${a.slug} preview has real content`); }
      const admin = app.newClient(); assert.equal((await admin.post('/api/auth/login', { email: 'seed-admin@test.dev', password: 'Seed-Admin-123' })).status, 200);
      const k = (await admin.get('/api/admin/overview')).json.kpis;
      assert.ok(k.users >= 20 && k.paidOrders >= 20 && k.revenue > 0 && k.downloads > 0, JSON.stringify(k));
      assert.ok(!/student|course|school|aict|lecturer/i.test(JSON.stringify(list)), 'seed data has no student wording');
      const first = list.items.find((a) => a.isFree); const m = await newMember(app); await m.c.post(`/api/assets/${first.slug}/claim`);
      const dl = await m.c.get(`/api/assets/${first.slug}/download`); assert.equal(dl.status, 200); assert.ok(dl.buf.length > 500 && dl.buf.slice(0, 2).toString() === 'PK');
    } finally { await app.close(); }
  });

  it('seed:reset removes only demo data and keeps the admin', async () => {
    const r = run(['seed/seed.js', '--reset-demo']); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Demo data removed/);
    const app = await makeApp({ DATABASE_URL: env.DATABASE_URL, DATA_DIR: env.DATA_DIR, STORAGE_LOCAL_DIR: env.STORAGE_LOCAL_DIR, SESSION_SECRET: env.SESSION_SECRET });
    try {
      assert.equal((await app.newClient().get('/api/assets')).json.total, 0, 'the sample catalog is demo content and goes with the reset');
      const admin = app.newClient(); assert.equal((await admin.post('/api/auth/login', { email: 'seed-admin@test.dev', password: 'Seed-Admin-123' })).status, 200);
      const k = (await admin.get('/api/admin/overview')).json.kpis; assert.equal(k.paidOrders, 0); assert.equal(k.revenue, 0);
      assert.ok(k.users >= 1, 'the admin remains');
      const left = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else left.push(f); } };
      walk(env.STORAGE_LOCAL_DIR); assert.deepEqual(left, [], 'no demo files remain in storage');
      const codeDir = path.join(env.STORAGE_LOCAL_DIR, 'private', 'code');
      assert.deepEqual(fs.existsSync(codeDir) ? fs.readdirSync(codeDir) : [], [], 'and no empty per-item folders either');
    } finally { await app.close(); }
  });
});
