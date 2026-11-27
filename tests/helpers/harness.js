'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createApp } = require('../../server/app');
const { createZip } = require('../../server/util/zip');

/** Starts a full app on a random port with an in-memory DB and a temp storage folder. */
async function makeApp(overrides = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pui-test-'));
  const app = createApp({
    __noEnvFile: true, NODE_ENV: 'test', DATABASE_URL: ':memory:', DATA_DIR: path.join(tmp, 'data'), STORAGE_LOCAL_DIR: path.join(tmp, 'storage'),
    RATE_LIMIT_SCALE: '1000', SESSION_SECRET: 'test-secret-test-secret-test-secret', ADMIN_EMAIL: 'admin@test.dev', ADMIN_PASSWORD: 'Admin-Test-123',
    // The paid code paths are kept behind PAID_ENABLED. The existing commerce
    // tests cover them, so they run with the switch on; the shipped default is
    // off, which is what the production-safety test checks separately.
    PAID_ENABLED: '1',
    ...overrides,
  });
  await app.init();
  const port = await app.listen(0);
  app.base = `http://127.0.0.1:${port}`;
  const close = app.close.bind(app);
  app.close = async () => { await close(); fs.rmSync(tmp, { recursive: true, force: true }); };
  app.newClient = () => new Client(app);
  return app;
}

class Client {
  constructor(app) { this.app = app; this.jar = {}; }
  cookieHeader() { return Object.entries(this.jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; '); }
  absorb(res) {
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair, ...attrs] = c.split(';'); const i = pair.indexOf('=');
      const name = pair.slice(0, i).trim(); const val = decodeURIComponent(pair.slice(i + 1));
      if (attrs.some((a) => /max-age=0/i.test(a)) || val === '') delete this.jar[name]; else this.jar[name] = val;
    }
  }
  async raw(method, url, { json, form, headers = {}, csrf = true, body, redirect = 'manual' } = {}) {
    if (!this.jar.pui_csrf) { const r = await fetch(this.app.base + '/api/config'); this.absorb(r); await r.arrayBuffer(); }
    const h = { cookie: this.cookieHeader(), ...headers };
    if (csrf && this.jar.pui_csrf) h['x-csrf-token'] = this.jar.pui_csrf;
    let b = body;
    if (json !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(json); }
    if (form) b = form;
    const res = await fetch(this.app.base + url, { method, headers: h, body: b, redirect });
    this.absorb(res);
    return res;
  }
  async req(method, url, opts) {
    const res = await this.raw(method, url, opts);
    const buf = Buffer.from(await res.arrayBuffer());
    let j = null; const ct = res.headers.get('content-type') || '';
    if (ct.includes('json')) { try { j = JSON.parse(buf.toString('utf8')); } catch { /* not json */ } }
    return { status: res.status, json: j, buf, text: ct.includes('json') || ct.startsWith('text') ? buf.toString('utf8') : '', headers: res.headers };
  }
  get(u, o) { return this.req('GET', u, o); }
  post(u, json, o) { return this.req('POST', u, { json, ...o }); }
  patch(u, json, o) { return this.req('PATCH', u, { json, ...o }); }
  put(u, json, o) { return this.req('PUT', u, { json, ...o }); }
  del(u, json, o) { return this.req('DELETE', u, { json, ...o }); }
}

let counter = 0;
const uniq = (p = 'user') => `${p}${Date.now().toString(36)}${++counter}`;

async function lastCode(app, email) {
  const msgs = (await app.repos.mailbox.list(100)).filter((m) => m.to === email.toLowerCase());
  if (!msgs.length) throw new Error('No mail for ' + email);
  return /\b(\d{6})\b/.exec(msgs[0].text)[1];
}

/** Sign up + verify (the verify call logs the client in). */
async function newMember(app, { name = 'Test Member', email, password = 'Member-Pass-1' } = {}) {
  const c = app.newClient(); email = email || `${uniq('m')}@test.dev`;
  const s = await c.post('/api/auth/signup', { name, email, password });
  if (s.status !== 201) throw new Error('signup failed ' + JSON.stringify(s.json));
  const v = await c.post('/api/auth/verify-email', { email, code: await lastCode(app, email) });
  if (v.status !== 200) throw new Error('verify failed ' + JSON.stringify(v.json));
  return { c, email, password, name, user: v.json.user };
}

async function newAdmin(app) {
  const c = app.newClient();
  await app.services.auth.ensureAdmin({ email: app.config.admin.email, password: app.config.admin.password });
  const r = await c.post('/api/auth/login', { email: app.config.admin.email, password: app.config.admin.password });
  if (r.status !== 200) throw new Error('admin login failed');
  return c;
}

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function codeZip(marker = 'MARK') {
  const big = Array.from({ length: 60 }, (_, i) => `/* line ${i + 1} ${marker}-${i + 1} */\nconsole.log(${i});`).join('\n');
  return createZip([
    { name: 'index.html', data: `<!doctype html><html><body><h1>Demo ${marker}</h1><script src="script.js"></script></body></html>` },
    { name: 'script.js', data: big }, { name: 'README.md', data: `# ${marker}\n` }, { name: 'LICENSE.txt', data: 'MIT' },
  ]);
}

function assetForm(fields, { code, preview, cover } = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  if (code) f.append('code', new Blob([code.data || code]), code.name || 'code.zip');
  if (preview) f.append('preview', new Blob([preview.data || preview]), preview.name || 'preview.html');
  if (cover) f.append('cover', new Blob([cover.data || cover]), cover.name || 'cover.png');
  return f;
}

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==', 'base64');
const PREVIEW_HTML = '<!doctype html><html><body style="background:#123"><h1>Preview</h1></body></html>';
async function adminCreateAsset(admin, over = {}, files = {}) {
  const fields = { title: over.title || `Asset ${uniq('a')}`, category: 'ui-components', summary: 'A test asset', description: 'Longer text', tags: ['one', 'two'], techStack: ['HTML'], license: 'standard', isFree: false, price: 5000, accent: 'violet', status: 'published', ...over };
  const zip = files.code === undefined ? codeZip(fields.title) : files.code;
  const r = await admin.req('POST', '/api/admin/assets', { form: assetForm(fields, { code: zip ? { data: zip, name: 'code.zip' } : null, preview: files.preview === undefined ? { data: Buffer.from(PREVIEW_HTML), name: 'preview.html' } : files.preview, cover: files.cover === undefined ? (files.preview === null && fields.status !== 'published' ? undefined : { data: PNG_1X1, name: 'cover.png' }) : files.cover }) });
  return { r, asset: r.json && r.json.asset, zip };
}

module.exports = { makeApp, Client, uniq, lastCode, newMember, newAdmin, sha, codeZip, assetForm, adminCreateAsset, PREVIEW_HTML, PNG_1X1 };
