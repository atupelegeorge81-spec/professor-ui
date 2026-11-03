'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makeApp, newMember, newAdmin, lastCode, uniq } = require('./helpers/harness');

describe('auth', () => {
  let app;
  before(async () => { app = await makeApp(); });
  after(async () => { await app.close(); });

  it('signup creates an unverified account and emails a 6 digit code (hashed in the DB)', async () => {
    const c = app.newClient(); const email = `${uniq()}@test.dev`;
    const r = await c.post('/api/auth/signup', { name: 'Neema Mushi', email, password: 'Strong-Pass-1' });
    assert.equal(r.status, 201);
    const u = await app.repos.users.byEmail(email);
    assert.equal(u.email_verified, 0);
    assert.notEqual(u.password_hash, 'Strong-Pass-1');
    assert.match(u.password_hash, /^scrypt\$/);
    const code = await lastCode(app, email);
    assert.match(code, /^\d{6}$/);
    const row = await app.repos.codes.latest(u.id, 'verify');
    assert.notEqual(row.code_hash, code);               // never stored in plain text
    assert.equal(row.code_hash.length, 64);
    const ttl = new Date(row.expires_at) - new Date(row.created_at);
    assert.ok(ttl > 9.9 * 60e3 && ttl <= 10.1 * 60e3, 'code lives 10 minutes');
    const me = await c.get('/api/auth/me');
    assert.equal(me.json.user, null, 'signup alone does not log in');
  });

  it('validates name, email and password', async () => {
    const c = app.newClient();
    assert.equal((await c.post('/api/auth/signup', { name: 'A', email: 'a@b.co', password: 'Strong-Pass-1' })).json.error.code, 'invalid_name');
    assert.equal((await c.post('/api/auth/signup', { name: 'Ok Name', email: 'nope', password: 'Strong-Pass-1' })).json.error.code, 'invalid_email');
    assert.equal((await c.post('/api/auth/signup', { name: 'Ok Name', email: `${uniq()}@test.dev`, password: 'short' })).json.error.code, 'weak_password');
    assert.equal((await c.post('/api/auth/signup', { name: 'Ok Name', email: `${uniq()}@test.dev`, password: 'password' })).json.error.code, 'weak_password');
  });

  it('does not log into a verified account by submitting its email to verification', async () => {
    const admin = await app.services.auth.ensureAdmin({ email: 'security-admin@test.dev', password: 'Admin-Strong-123' });
    const stranger = app.newClient();
    const r = await stranger.post('/api/auth/verify-email', { email: admin.email, code: '000000' });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.code, 'already_verified');
    assert.equal((await stranger.get('/api/auth/me')).json.user, null);
    assert.equal((await stranger.get('/api/admin/overview')).status, 401);
    await app.repos.users.delete(admin.id);
  });

  it('refuses a second signup for a verified email', async () => {
    const m = await newMember(app);
    const r = await app.newClient().post('/api/auth/signup', { name: 'Someone', email: m.email, password: 'Strong-Pass-1' });
    assert.equal(r.status, 409); assert.equal(r.json.error.code, 'email_taken');
  });

  it('wrong code is rejected with attempts left, and 5 wrong tries lock the code (even the right one)', async () => {
    const c = app.newClient(); const email = `${uniq()}@test.dev`;
    await c.post('/api/auth/signup', { name: 'Lock Test', email, password: 'Strong-Pass-1' });
    const good = await lastCode(app, email); const bad = good === '000000' ? '111111' : '000000';
    let r = await c.post('/api/auth/verify-email', { email, code: bad });
    assert.equal(r.status, 400); assert.equal(r.json.error.code, 'code_wrong'); assert.equal(r.json.error.attemptsLeft, 4);
    for (let i = 0; i < 3; i++) await c.post('/api/auth/verify-email', { email, code: bad });
    r = await c.post('/api/auth/verify-email', { email, code: bad });
    assert.equal(r.json.error.code, 'too_many_attempts');
    r = await c.post('/api/auth/verify-email', { email, code: good });
    assert.equal(r.status, 400); assert.equal(r.json.error.code, 'too_many_attempts', 'the correct code no longer works after 5 misses');
    assert.equal((await app.repos.users.byEmail(email)).email_verified, 0);
  });

  it('expired code is rejected', async () => {
    const c = app.newClient(); const email = `${uniq()}@test.dev`;
    await c.post('/api/auth/signup', { name: 'Expire Test', email, password: 'Strong-Pass-1' });
    const code = await lastCode(app, email);
    await app.db.run('UPDATE codes SET expires_at = ?', [new Date(Date.now() - 1000).toISOString()]);
    const r = await c.post('/api/auth/verify-email', { email, code });
    assert.equal(r.json.error.code, 'code_expired');
  });

  it('a code cannot be reused', async () => {
    const m = await newMember(app);
    // verified already; use reset codes to test single use
    await m.c.post('/api/auth/logout', {});
    await app.newClient().post('/api/auth/forgot', { email: m.email });
    const code = await lastCode(app, m.email);
    const c = app.newClient();
    assert.equal((await c.post('/api/auth/forgot/verify', { email: m.email, code })).status, 200);
    const again = await c.post('/api/auth/forgot/verify', { email: m.email, code });
    assert.equal(again.status, 400); assert.equal(again.json.error.code, 'code_used');
  });

  it('resend has a 60 second cooldown, and a new code kills the old one', async () => {
    const c = app.newClient(); const email = `${uniq()}@test.dev`;
    await c.post('/api/auth/signup', { name: 'Resend Test', email, password: 'Strong-Pass-1' });
    const first = await lastCode(app, email);
    const r = await c.post('/api/auth/resend-code', { email });
    assert.equal(r.status, 429); assert.equal(r.json.error.code, 'resend_cooldown'); assert.ok(r.json.error.retryAfter <= 60);
    assert.equal((await app.repos.mailbox.list(100)).filter((m) => m.to === email).length, 1, 'no second mail inside the cooldown');
    const u = await app.repos.users.byEmail(email);
    await app.db.run('UPDATE codes SET created_at = ? WHERE user_id = ?', [new Date(Date.now() - 61e3).toISOString(), u.id]);
    await c.post('/api/auth/resend-code', { email });
    const second = await lastCode(app, email);
    assert.equal((await app.repos.mailbox.list(100)).filter((m) => m.to === email).length, 2);
    if (first !== second) assert.equal((await c.post('/api/auth/verify-email', { email, code: first })).status, 400, 'old code is dead');
    assert.equal((await c.post('/api/auth/verify-email', { email, code: second })).status, 200);
  });

  it('signup directly hits the cooldown on a repeat', async () => {
    const c = app.newClient(); const email = `${uniq()}@test.dev`;
    await c.post('/api/auth/signup', { name: 'Twice Test', email, password: 'Strong-Pass-1' });
    const r = await c.post('/api/auth/signup', { name: 'Twice Test', email, password: 'Strong-Pass-1' });
    assert.equal(r.status, 201);
    assert.equal((await app.repos.mailbox.list(100)).filter((m) => m.to === email).length, 1);
  });

  it('login: right password works, wrong one gives one generic error, unverified can log in but is flagged', async () => {
    const m = await newMember(app);
    const c = app.newClient();
    const bad = await c.post('/api/auth/login', { email: m.email, password: 'wrong-pass-1' });
    assert.equal(bad.status, 401); assert.equal(bad.json.error.code, 'bad_credentials');
    const none = await c.post('/api/auth/login', { email: 'nobody@test.dev', password: 'wrong-pass-1' });
    assert.equal(none.json.error.message, bad.json.error.message, 'same message for unknown email');
    const ok = await c.post('/api/auth/login', { email: m.email.toUpperCase(), password: m.password });
    assert.equal(ok.status, 200); assert.equal(ok.json.user.email, m.email);
    // unverified
    const email = `${uniq()}@test.dev`; const c2 = app.newClient();
    await c2.post('/api/auth/signup', { name: 'Unverified One', email, password: 'Strong-Pass-1' });
    const l = await c2.post('/api/auth/login', { email, password: 'Strong-Pass-1' });
    assert.equal(l.status, 200); assert.equal(l.json.needsVerification, true); assert.equal(l.json.user.emailVerified, false);
  });

  it('session cookie is httpOnly + SameSite; logout kills the session server side', async () => {
    const m = await newMember(app);
    const res = await m.c.raw('POST', '/api/auth/login', { json: { email: m.email, password: m.password } });
    const sc = res.headers.getSetCookie().find((x) => x.startsWith('pui_sid='));
    assert.match(sc, /HttpOnly/i); assert.match(sc, /SameSite=Lax/i);
    const token = m.c.jar.pui_sid;
    assert.equal((await m.c.get('/api/auth/me')).json.user.email, m.email);
    await m.c.post('/api/auth/logout', {});
    assert.equal((await m.c.get('/api/auth/me')).json.user, null);
    // the old cookie value is useless even if replayed
    const replay = app.newClient(); replay.jar.pui_sid = token;
    assert.equal((await replay.get('/api/auth/me')).json.user, null);
    // the DB stores only a hash of the token
    assert.equal(await app.db.get('SELECT 1 AS x FROM sessions WHERE id = ?', [token]), undefined);
  });

  it('CSRF: unsafe requests without the token are blocked', async () => {
    const c = app.newClient();
    const r = await c.post('/api/auth/login', { email: 'a@b.co', password: 'x' }, { csrf: false });
    assert.equal(r.status, 403); assert.equal(r.json.error.code, 'csrf');
    const o = await c.post('/api/auth/login', { email: 'a@b.co', password: 'x' }, { headers: { origin: 'https://evil.example' } });
    assert.equal(o.status, 403); assert.equal(o.json.error.code, 'bad_origin');
  });

  it('forgot password: code -> verify -> new password; old sessions die; old password stops working', async () => {
    const m = await newMember(app);
    const other = app.newClient();                                       // a second device
    assert.equal((await other.post('/api/auth/login', { email: m.email, password: m.password })).status, 200);
    const f = await app.newClient().post('/api/auth/forgot', { email: m.email });
    assert.equal(f.status, 200);
    const code = await lastCode(app, m.email);
    const c = app.newClient();
    const v = await c.post('/api/auth/forgot/verify', { email: m.email, code });
    assert.equal(v.status, 200); assert.ok(v.json.resetToken);
    const weak = await c.post('/api/auth/reset', { token: v.json.resetToken, password: 'short' });
    assert.equal(weak.json.error.code, 'weak_password');
    const r = await c.post('/api/auth/reset', { token: v.json.resetToken, password: 'Brand-New-Pass-9' });
    assert.equal(r.status, 200);
    assert.equal((await m.c.get('/api/auth/me')).json.user, null, 'session 1 invalidated');
    assert.equal((await other.get('/api/auth/me')).json.user, null, 'session 2 invalidated');
    assert.equal((await app.newClient().post('/api/auth/login', { email: m.email, password: m.password })).status, 401);
    assert.equal((await app.newClient().post('/api/auth/login', { email: m.email, password: 'Brand-New-Pass-9' })).status, 200);
    const again = await c.post('/api/auth/reset', { token: v.json.resetToken, password: 'Another-Pass-77' });
    assert.equal(again.status, 400); assert.equal(again.json.error.code, 'reset_expired', 'reset token is single use');
  });

  it('forgot does not reveal whether an email has an account', async () => {
    const a = await app.newClient().post('/api/auth/forgot', { email: 'ghost@test.dev' });
    const m = await newMember(app);
    const b = await app.newClient().post('/api/auth/forgot', { email: m.email });
    assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(a.json.message, b.json.message);
    assert.equal((await app.repos.mailbox.list(100)).filter((x) => x.to === 'ghost@test.dev').length, 0);
  });

  it('role protection: anonymous 401, member 403, admin 200 on every admin route group', async () => {
    const m = await newMember(app); const admin = await newAdmin(app);
    const routes = ['/api/admin/overview', '/api/admin/assets', '/api/admin/orders', '/api/admin/users', '/api/admin/reviews', '/api/admin/settings', '/api/admin/system'];
    for (const r of routes) {
      assert.equal((await app.newClient().get(r)).status, 401, `anon ${r}`);
      assert.equal((await m.c.get(r)).status, 403, `member ${r}`);
      assert.equal((await admin.get(r)).status, 200, `admin ${r}`);
    }
    assert.equal((await m.c.post('/api/admin/demo/clear', {})).status, 403);
    assert.equal((await m.c.req('POST', '/api/admin/assets', { form: new FormData() })).status, 403);
    assert.equal((await m.c.del('/api/admin/assets/x')).status, 403);
  });

  it('auth routes are rate limited', async () => {
    const strict = await makeApp({ RATE_LIMIT_SCALE: '1' });
    try {
      const c = strict.newClient(); let last;
      for (let i = 0; i < 12; i++) last = await c.post('/api/auth/login', { email: 'x@test.dev', password: 'wrong-pass-1' });
      assert.equal(last.status, 429); assert.equal(last.json.error.code, 'rate_limited'); assert.ok(last.headers.get('retry-after'));
    } finally { await strict.close(); }
  });

  it('profile update, change password (keeps this session, drops others), delete account', async () => {
    const m = await newMember(app);
    const dev2 = app.newClient(); await dev2.post('/api/auth/login', { email: m.email, password: m.password });
    assert.equal((await m.c.patch('/api/me', { name: 'New Name' })).json.user.name, 'New Name');
    assert.equal((await m.c.post('/api/me/password', { current: 'wrong', next: 'Another-Pass-5' })).json.error.code, 'wrong_password');
    assert.equal((await m.c.post('/api/me/password', { current: m.password, next: 'Another-Pass-5' })).status, 200);
    assert.equal((await m.c.get('/api/auth/me')).json.user.email, m.email, 'this session stays');
    assert.equal((await dev2.get('/api/auth/me')).json.user, null, 'other session dropped');
    assert.equal((await m.c.del('/api/me', { password: 'nope' })).status, 400);
    assert.equal((await m.c.del('/api/me', { password: 'Another-Pass-5' })).status, 200);
    assert.equal(await app.repos.users.byEmail(m.email), undefined);
    assert.equal((await m.c.get('/api/auth/me')).json.user, null);
  });

  it('suspended users cannot log in and lose their sessions', async () => {
    const m = await newMember(app); const admin = await newAdmin(app);
    const s = await admin.patch(`/api/admin/users/${m.user.id}`, { status: 'suspended' });
    assert.equal(s.status, 200);
    assert.equal((await m.c.get('/api/auth/me')).json.user, null);
    const l = await app.newClient().post('/api/auth/login', { email: m.email, password: m.password });
    assert.equal(l.status, 403); assert.equal(l.json.error.code, 'account_suspended');
    assert.equal((await admin.patch(`/api/admin/users/${(await app.repos.users.byEmail(app.config.admin.email)).id}`, { status: 'suspended' })).status, 403, 'admin cannot lock themselves out');
  });

  it('Google sign-in reports "not configured" without keys', async () => {
    const r = await app.newClient().get('/api/auth/google');
    assert.equal(r.status, 501); assert.equal(r.json.error.code, 'google_not_configured');
    assert.match(r.json.error.message, /not configured yet/i);
    assert.equal((await app.newClient().get('/api/config')).json.google, false);
  });
});
