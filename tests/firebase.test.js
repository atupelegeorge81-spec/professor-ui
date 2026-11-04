'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { makeApp, newMember } = require('./helpers/harness');

const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicPem = keys.publicKey.export({ type: 'spki', format: 'pem' });
const kid = 'firebase-test-key';
let certs;

function jwt(claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const uid = claims.uid || 'firebase-user-1';
  const provider = claims.provider || 'password';
  const email = claims.email || 'member@test.dev';
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    iss: claims.iss || 'https://securetoken.google.com/professorui',
    aud: claims.aud || 'professorui',
    auth_time: now, iat: now, exp: now + (claims.expiresIn === undefined ? 3600 : claims.expiresIn),
    sub: uid, user_id: uid, email, email_verified: !!claims.verified,
    name: claims.name || 'Firebase Member',
    firebase: { sign_in_provider: provider, identities: provider === 'google.com' ? { 'google.com': [claims.googleId || 'google-sub-1'] } : { password: [email] } },
  })).toString('base64url');
  const signature = crypto.createSign('RSA-SHA256').update(`${header}.${payload}`).sign(claims.privateKey || keys.privateKey).toString('base64url');
  return `${header}.${payload}.${signature}`;
}

const config = () => ({
  FIREBASE_API_KEY: 'public-browser-key', FIREBASE_AUTH_DOMAIN: 'professorui.firebaseapp.com', FIREBASE_PROJECT_ID: 'professorui',
  FIREBASE_APP_ID: 'firebase-web-app', FIREBASE_CERT_URL: `http://127.0.0.1:${certs.address().port}/certs`,
});
const exchange = (client, token, extra = {}) => client.post('/api/auth/firebase', { idToken: token, ...extra });

describe('Firebase Authentication with real JWT verification', () => {
  before(async () => {
    certs = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' });
      res.end(JSON.stringify({ [kid]: publicPem }));
    });
    await new Promise((resolve) => certs.listen(0, '127.0.0.1', resolve));
  });
  after(() => new Promise((resolve) => certs.close(resolve)));

  it('creates a pending email/password user, then verifies the same account and starts a backend session', async () => {
    const app = await makeApp(config());
    try {
      const c = app.newClient(); const email = 'New.Firebase@Test.dev'; const uid = 'firebase-password-1';
      const pending = await exchange(c, jwt({ uid, email, verified: false }), { name: 'New Firebase User', intent: 'signup' });
      assert.equal(pending.status, 200); assert.equal(pending.json.needsVerification, true); assert.equal(c.jar.pui_sid, undefined);
      const stored = await app.repos.users.byEmail(email); assert.equal(stored.firebase_uid, uid); assert.equal(stored.email_verified, 0); assert.equal(stored.role, 'member');

      const verified = await exchange(c, jwt({ uid, email, verified: true }), { intent: 'verify' });
      assert.equal(verified.status, 200); assert.equal(verified.json.needsVerification, false); assert.ok(c.jar.pui_sid);
      const me = (await c.get('/api/auth/me')).json.user;
      assert.equal(me.id, stored.id); assert.equal(me.email, email.toLowerCase()); assert.equal(me.emailVerified, true); assert.equal(me.firebase, true); assert.equal(me.hasPassword, false);
      assert.equal((await app.repos.users.list({ q: 'new.firebase' })).total, 1);
    } finally { await app.close(); }
  });

  it('never links an unverified identity by email, then links verified Google to the same user and preserves role/password', async () => {
    const app = await makeApp(config());
    try {
      const member = await newMember(app, { email: 'existing@test.dev' });
      await app.repos.users.update(member.user.id, { role: 'admin' });
      const c = app.newClient();
      const rejected = await exchange(c, jwt({ uid: 'unverified-attacker', email: member.email, verified: false }), { intent: 'signup' });
      assert.equal(rejected.status, 409); assert.equal(rejected.json.error.code, 'email_taken'); assert.equal(c.jar.pui_sid, undefined);
      assert.equal((await app.repos.users.byId(member.user.id)).firebase_uid, null);

      const google = jwt({ uid: 'firebase-google-1', googleId: 'google-existing-1', email: member.email, verified: true, provider: 'google.com', name: 'Existing Member' });
      const linked = await exchange(c, google, { intent: 'google' });
      assert.equal(linked.status, 200, JSON.stringify(linked.json)); assert.equal(linked.json.needsVerification, false); assert.ok(c.jar.pui_sid);
      const me = (await c.get('/api/auth/me')).json.user;
      assert.equal(me.id, member.user.id); assert.equal(me.role, 'admin'); assert.equal(me.emailVerified, true); assert.equal(me.googleLinked, true); assert.equal(me.firebase, true);
      assert.equal((await app.newClient().post('/api/auth/login', { email: member.email, password: member.password })).status, 200, 'legacy password still works');

      const repeat = app.newClient(); const again = await exchange(repeat, google, { intent: 'google' });
      assert.equal(again.status, 200); assert.equal(again.json.user.id, member.user.id);
      assert.equal((await app.repos.users.list({ q: 'existing@test.dev' })).total, 1);
    } finally { await app.close(); }
  });

  it('rejects wrong audiences, expired tokens and tampered payloads', async () => {
    const app = await makeApp(config());
    try {
      for (const token of [jwt({ aud: 'another-project' }), jwt({ expiresIn: -120 }), 'not-a-jwt']) {
        const response = await exchange(app.newClient(), token);
        assert.equal(response.status, 401); assert.equal(response.json.error.code, 'firebase_invalid');
      }
      const valid = jwt({ uid: 'tamper-user', email: 'safe@test.dev', verified: true });
      const [head, body, signature] = valid.split('.');
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString()); payload.email = 'attacker@test.dev';
      const tampered = `${head}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${signature}`;
      const bad = await exchange(app.newClient(), tampered);
      assert.equal(bad.status, 401); assert.equal(await app.repos.users.byEmail('attacker@test.dev'), undefined);
    } finally { await app.close(); }
  });

  it('does not let a suspended user sign in through Firebase', async () => {
    const app = await makeApp(config());
    try {
      const token = jwt({ uid: 'suspended-firebase', email: 'suspended@test.dev', verified: true });
      const c = app.newClient(); assert.equal((await exchange(c, token)).status, 200);
      const id = (await c.get('/api/auth/me')).json.user.id;
      await app.repos.users.update(id, { status: 'suspended' });
      const other = app.newClient(); const blocked = await exchange(other, token);
      assert.equal(blocked.status, 403); assert.equal(blocked.json.error.code, 'account_suspended'); assert.equal(other.jar.pui_sid, undefined);
    } finally { await app.close(); }
  });

  it('enables real sign-up in production without exposing server-only token verification settings', async () => {
    const app = await makeApp({ ...config(), NODE_ENV: 'production', APP_URL: 'https://example.test', SMTP_HOST: '', PAYMENT_PROVIDER: 'mock' });
    try {
      const c = app.newClient(); const cfg = (await c.get('/api/config')).json;
      assert.equal(cfg.signupAvailable, true); assert.equal(cfg.firebase.enabled, true); assert.equal(cfg.firebase.apiKey, 'public-browser-key');
      assert.equal(cfg.firebase.certUrl, undefined); assert.equal(cfg.google, false);
      const health = (await c.get('/api/health')).json; assert.equal(health.google.configured, true);
      const login = await c.get('/login');
      assert.match(login.headers.get('content-security-policy'), /identitytoolkit\.googleapis\.com/);
      assert.match(login.headers.get('content-security-policy'), /professorui\.firebaseapp\.com/);
      assert.equal(login.headers.get('cross-origin-opener-policy'), 'unsafe-none');
      const signup = await c.get('/signup');
      assert.equal(signup.headers.get('cross-origin-opener-policy'), 'unsafe-none');
      const home = await c.get('/');
      assert.equal(home.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    } finally { await app.close(); }
  });
});

describe('Google browser flow regression', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const root = path.join(__dirname, '..');
  const flow = fs.readFileSync(path.join(root, 'web/assets/js/lib/firebase-flow.js'), 'utf8');
  const recovery = () => {
    const source = flow.slice(flow.indexOf('async function credentialWithLateRecovery'), flow.indexOf('export async function signInGoogle'));
    return vm.runInNewContext(`(${source})`, { setTimeout, clearTimeout });
  };

  it('uses popup only, resets logout runtime and patches the Firebase SDK', () => {
    const signIn = flow.slice(flow.indexOf('export async function signInGoogle'), flow.indexOf('async function currentUser'));
    assert.match(signIn, /signInWithPopup/);
    assert.match(signIn, /onIdTokenChanged/);
    assert.match(signIn, /credentialWithLateRecovery/);
    assert.match(signIn, /watchGooglePopup/);
    assert.doesNotMatch(flow, /getRedirectResult|completeGoogleRedirect|GOOGLE_PENDING/);
    for (const page of ['login', 'signup']) {
      const source = fs.readFileSync(path.join(root, `web/assets/js/pages/${page}.js`), 'utf8');
      assert.doesNotMatch(source, /completeGoogleRedirect/);
    }
    const boot = fs.readFileSync(path.join(root, 'web/assets/js/lib/boot.js'), 'utf8');
    const logout = boot.slice(boot.indexOf('const out = async'), boot.indexOf("$('#logout')"));
    assert.match(logout, /logoutFirebase/);
    assert.match(logout, /location\.assign\('\/'\)/);
    assert.doesNotMatch(logout, /navigate\('\/'\)/);
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
    assert.equal(lock.packages['node_modules/@firebase/auth'].version, '1.13.9');
  });

  it('recovers a delayed Google user after a false popup cancellation', async () => {
    const late = { user: { uid: 'late-google-user' } };
    const error = Object.assign(new Error('popup closed'), { code: 'auth/popup-closed-by-user' });
    const authState = new Promise((resolve) => setTimeout(() => resolve(late), 15));
    assert.equal(await recovery()(Promise.reject(error), authState, 100), late);
    const immediate = { user: { uid: 'immediate-google-user' } };
    assert.equal(await recovery()(Promise.resolve(immediate), new Promise(() => {}), 10), immediate);
  });

  it('reports direct popup closure immediately and still recovers a real late Google user', async () => {
    const late = { user: { uid: 'late-after-close' } };
    const error = Object.assign(new Error('window closed'), { code: 'auth/popup-closed-by-user', puiPopupClosed: true });
    const events = [];
    const authState = new Promise((resolve) => setTimeout(() => resolve(late), 20));
    const pending = recovery()(new Promise(() => {}), authState, 100, {
      closed: Promise.reject(error),
      onCancel: () => events.push('cancel'),
      onRecover: () => events.push('recover'),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(events, ['cancel'], 'the UI is notified before the recovery grace expires');
    assert.equal(await pending, late);
    assert.deepEqual(events, ['cancel', 'recover']);
    const latePopup = new Promise((resolve) => setTimeout(() => resolve(late), 20));
    assert.equal(await recovery()(latePopup, new Promise(() => {}), 100, { closed: Promise.reject(error) }), late, 'the original popup promise can also complete after its window closes');
    const lateState = new Promise((resolve) => setTimeout(() => resolve(late), 20));
    assert.equal(await recovery()(Promise.reject(error), lateState, 100, { closed: Promise.reject(error) }), late, 'a later Firebase cancellation does not erase a real auth-state recovery');
  });

  it('keeps genuine cancellation and does not delay unrelated errors', async () => {
    const cancelled = Object.assign(new Error('really closed'), { code: 'auth/popup-closed-by-user' });
    await assert.rejects(recovery()(Promise.reject(cancelled), new Promise(() => {}), 15), (error) => error === cancelled);
    const unauthorized = Object.assign(new Error('bad domain'), { code: 'auth/unauthorized-domain' });
    await assert.rejects(recovery()(Promise.reject(unauthorized), new Promise(() => {}), 1000), (error) => error === unauthorized);
  });

  it('keeps the Google button white and connects immediate cancellation to the UI', () => {
    const css = fs.readFileSync(path.join(root, 'web/assets/css/glass.css'), 'utf8');
    assert.match(css, /\.btn\.gbtn:hover, \.btn\.gbtn\[aria-busy="true"\], \.btn\.gbtn\[aria-busy="true"\]:hover \{ background-color: #fff; color: #111; \}/);
    assert.match(css, /\.btn\.gbtn\[aria-busy="true"\] \{ opacity: 1; filter: none; \}/);
    const ui = fs.readFileSync(path.join(root, 'web/assets/js/lib/auth-ui.js'), 'utf8');
    assert.match(ui, /onCancel: cancel, onRecover: connect, isCurrent: current/);
    assert.match(ui, /if \(!current\(\)\) return;/);
  });
});

describe('Firebase helper pages are served from the website\'s own domain (fixes "Google sign-in was cancelled")', () => {
  let upstream; let seen;
  const env = (extra = {}) => ({ FIREBASE_API_KEY: 'k', FIREBASE_PROJECT_ID: 'professorui', FIREBASE_APP_ID: 'a', FIREBASE_AUTH_DOMAIN: 'shop.example.com', FIREBASE_AUTH_PROXY_UPSTREAM: `http://127.0.0.1:${upstream.address().port}`, ...extra });
  before(async () => {
    upstream = http.createServer((req, res) => {
      seen = { url: req.url, host: req.headers.host, cookie: req.headers.cookie };
      res.writeHead(200, { 'content-type': 'text/html', 'x-from': 'firebase', 'set-cookie': 'leak=1' }); res.end('<html>handler</html>');
    });
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  });
  after(() => new Promise((resolve) => upstream.close(resolve)));

  it('forwards /__/auth/* untouched, without our CSP, frame or opener headers, and without cookies', async () => {
    const app = await makeApp(env());
    try {
      const c = app.newClient(); c.jar.pui_sid = 'should-not-leak';
      const r = await c.get('/__/auth/handler?apiKey=k&mode=signIn');
      assert.equal(r.status, 200); assert.equal(r.text, '<html>handler</html>'); assert.equal(r.headers.get('x-from'), 'firebase');
      assert.equal(r.headers.get('content-security-policy'), null); assert.equal(r.headers.get('x-frame-options'), null); assert.equal(r.headers.get('cross-origin-opener-policy'), null);
      assert.equal(r.headers.get('set-cookie'), null);
      assert.equal(seen.url, '/__/auth/handler?apiKey=k&mode=signIn'); assert.equal(seen.cookie, undefined);
      const login = await c.get('/login'); assert.ok(login.headers.get('content-security-policy')); assert.equal(login.headers.get('x-frame-options'), 'DENY');
      assert.equal((await c.get('/__/other/x')).status, 404);                       // only the three Firebase prefixes
    } finally { await app.close(); }
  });

  it('is off when authDomain is the default firebaseapp.com domain', async () => {
    const app = await makeApp(env({ FIREBASE_AUTH_DOMAIN: 'professorui.firebaseapp.com' }));
    try { assert.equal((await app.newClient().get('/__/auth/handler')).status, 404); } finally { await app.close(); }
  });
});
