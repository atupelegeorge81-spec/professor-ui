'use strict';
const { hashPassword, verifyPassword, hmac, sixDigits, safeEqual, randomToken, sha256 } = require('../util/crypto');
const { HttpError, bad, conflict, forbidden } = require('../util/errors');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const WEAK = new Set(['password', '12345678', '123456789', 'qwertyui', 'password1', 'iloveyou', '11111111', 'abcdefgh']);

function validEmail(e) { const v = String(e || '').trim().toLowerCase(); if (!EMAIL_RE.test(v) || v.length > 254) throw bad('invalid_email', 'That email does not look right.'); return v; }
function validName(n) { const v = String(n || '').replace(/\s+/g, ' ').trim(); if (v.length < 2 || v.length > 60) throw bad('invalid_name', 'Please type your name (2 to 60 characters).'); return v; }
function validPassword(p) {
  const v = String(p || '');
  if (v.length < 8) throw bad('weak_password', 'Use at least 8 characters.');
  if (v.length > 128) throw bad('weak_password', 'That password is too long (128 characters max).');
  if (WEAK.has(v.toLowerCase()) || /^(.)\1+$/.test(v)) throw bad('weak_password', 'That password is too easy to guess. Try a longer one.');
  return v;
}

function create({ config, repos, sessions, mailer }) {
  const L = config.authLimits;
  const brand = config.store.name;
  const minutes = Math.round(L.codeTtlMs / 60000);
  const codeHash = (userId, purpose, code) => hmac(config.secret, `${userId}:${purpose}:${code}`);
  const DUMMY = hashPassword('dummy-password-for-timing');

  async function issueCode(user, purpose) {
    const last = await repos.codes.latest(user.id, purpose);
    if (last) {
      const wait = new Date(last.created_at).getTime() + L.resendCooldownMs - Date.now();
      if (wait > 0) throw new HttpError(429, 'resend_cooldown', `Please wait ${Math.ceil(wait / 1000)} seconds before asking for another code.`, { retryAfter: Math.ceil(wait / 1000) });
    }
    await repos.codes.invalidateAll(user.id, purpose);
    const code = sixDigits();
    const codeId = await repos.codes.create({ userId: user.id, purpose, codeHash: codeHash(user.id, purpose, code), expiresAt: new Date(Date.now() + L.codeTtlMs).toISOString() });
    const tpl = purpose === 'verify' ? mailer.templates.verifyEmail : mailer.templates.resetPassword;
    try {
      await mailer.send({ to: user.email, ...tpl({ brand, name: user.name, code, minutes }) });
    } catch (err) {
      // Never leave an unsent code behind (it would block the next try for a minute) and never echo SMTP credentials into logs.
      await repos.codes.remove(codeId);
      const safe = String(err.message || err).split(config.mail.pass || '\u0000').join('***');
      console.error(`[mail] could not send the ${purpose} email: ${safe}`);
      throw new HttpError(502, 'mail_failed', 'We could not send the email right now. Please try again in a moment.');
    }
    return { cooldown: Math.round(L.resendCooldownMs / 1000), sent: true };
  }

  async function checkCode(user, purpose, code) {
    const c = String(code || '').replace(/\s/g, '');
    if (!/^\d{6}$/.test(c)) throw bad('code_invalid', 'Type the 6 digit code from the email.');
    const row = await repos.codes.latest(user.id, purpose);
    if (!row) throw bad('code_expired', 'There is no active code. Ask for a new one.');
    if (row.consumed_at) throw bad(row.attempts >= L.maxAttempts ? 'too_many_attempts' : 'code_used', row.attempts >= L.maxAttempts ? 'Too many wrong tries. Ask for a new code.' : 'That code was already used. Ask for a new one if you need it.');
    if (new Date(row.expires_at) < new Date()) throw bad('code_expired', 'That code has expired. Ask for a new one.');
    if (row.attempts >= L.maxAttempts) throw bad('too_many_attempts', 'Too many wrong tries. Ask for a new code.');
    if (!safeEqual(codeHash(user.id, purpose, c), row.code_hash)) {
      await repos.codes.addAttempt(row.id);
      const left = L.maxAttempts - (row.attempts + 1);
      if (left <= 0) { await repos.codes.consume(row.id); throw bad('too_many_attempts', 'Too many wrong tries. Ask for a new code.'); }
      throw bad('code_wrong', `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`, { attemptsLeft: left });
    }
    await repos.codes.consume(row.id);
    return row;
  }

  const api = {
    validEmail, validName, validPassword,
    async signup({ name, email, password }) {
      const n = validName(name); const e = validEmail(email); const p = validPassword(password);
      if (e === config.demo.email) throw conflict('email_taken', 'That address is reserved.');
      let user = await repos.users.byEmail(e);
      if (user && (user.email_verified || user.status !== 'active')) throw conflict('email_taken', 'An account with this email already exists. Try logging in.');
      const hash = await hashPassword(p);
      if (user) user = await repos.users.update(user.id, { name: n, password_hash: hash });
      else user = await repos.users.create({ email: e, name: n, passwordHash: hash });
      // The account exists either way. If the email could not be sent, say so and let the person press "Resend".
      const out = await issueCode(user, 'verify').catch((err) => {
        if (err.code === 'resend_cooldown') return { cooldown: err.extra.retryAfter, sent: true };
        if (err.code === 'mail_failed') return { cooldown: 0, sent: false };
        throw err;
      });
      return { email: user.email, cooldown: out.cooldown, emailSent: out.sent };
    },
    async verifyEmail({ email, code }) {
      const user = await repos.users.byEmail(validEmail(email));
      if (!user) throw bad('code_expired', 'There is no active code. Ask for a new one.');
      // A verified address is not proof of identity. Never create a session from
      // an email address alone, even if the caller repeats an old verification code.
      if (user.email_verified) throw bad('already_verified', 'This email is already confirmed. Please log in.');
      await checkCode(user, 'verify', code);
      return repos.users.update(user.id, { email_verified: 1 });
    },
    async resendCode({ email, purpose = 'verify' }) {
      const user = await repos.users.byEmail(validEmail(email));
      if (!user || user.email === config.demo.email || (purpose === 'verify' && user.email_verified) || user.status !== 'active') return { cooldown: Math.round(L.resendCooldownMs / 1000) }; // never reveal which emails exist
      return issueCode(user, purpose === 'reset' ? 'reset' : 'verify');
    },
    async login({ email, password }) {
      const user = await repos.users.byEmail(String(email || '').trim().toLowerCase());
      const ok = user && user.password_hash ? await verifyPassword(String(password || ''), user.password_hash) : (await verifyPassword(String(password || ''), await DUMMY), false);
      if (!ok || user.email === config.demo.email) throw new HttpError(401, 'bad_credentials', 'Email or password is not right.');
      if (user.status !== 'active') throw forbidden('account_suspended', 'This account is suspended. Contact support.');
      await repos.users.update(user.id, { last_login_at: new Date().toISOString() });
      return repos.users.byId(user.id);
    },
    async demoUser() {
      if (!config.demo.enabled) throw new HttpError(404, 'demo_disabled', 'Demo access is not enabled.');
      const email = config.demo.email;
      let user = await repos.users.byEmail(email);
      if (!user) {
        try { user = await repos.users.create({ email, name: 'Demo Visitor', role: 'member', emailVerified: true, isDemo: true }); }
        catch (err) { // Another request may have created the same reserved identity.
          user = await repos.users.byEmail(email);
          if (!user) throw err;
        }
      }
      // Never promote or repurpose an existing real user, even if the reserved
      // address was somehow taken. Fail closed on any unexpected account changes.
      if (!user.is_demo || user.role !== 'member' || user.status !== 'active' || !user.email_verified || user.password_hash || user.google_id) {
        throw new HttpError(503, 'demo_unavailable', 'Demo access is temporarily unavailable.');
      }
      if (sessions.kind === 'db') await repos.sessions.purgeExpiredForUser(user.id);
      return user;
    },
    async startSession(user, ctx) {
      const ttlMs = user.is_demo && user.email === config.demo.email ? config.demo.sessionTtlMs : L.sessionTtlMs;
      const { token } = await sessions.create(user.id, { ip: ctx.ip, userAgent: ctx.req.headers['user-agent'] }, ttlMs);
      return token;
    },
    async forgot({ email }) {
      const e = validEmail(email);
      const user = await repos.users.byEmail(e);
      if (user && user.email !== config.demo.email && user.status === 'active') await issueCode(user, 'reset').catch((err) => { if (err.code !== 'resend_cooldown' && err.code !== 'mail_failed') throw err; }); // same answer whether or not the account exists
      return { ok: true, cooldown: Math.round(L.resendCooldownMs / 1000) };
    },
    async forgotVerify({ email, code }) {
      const user = await repos.users.byEmail(validEmail(email));
      if (!user) throw bad('code_expired', 'There is no active code. Ask for a new one.');
      const row = await checkCode(user, 'reset', code);
      const token = randomToken(32);
      await repos.codes.setResetToken(row.id, sha256(token), new Date(Date.now() + L.codeTtlMs).toISOString());
      return { resetToken: token };
    },
    async reset({ token, password }) {
      const p = validPassword(password);
      const row = token ? await repos.codes.byResetTokenHash(sha256(String(token))) : null;
      if (!row || row.purpose !== 'reset' || !row.reset_expires_at || new Date(row.reset_expires_at) < new Date()) throw bad('reset_expired', 'This reset link has expired. Start again.');
      const user = await repos.users.byId(row.user_id);
      if (!user) throw bad('reset_expired', 'This reset link has expired. Start again.');
      await repos.users.update(user.id, { password_hash: await hashPassword(p), email_verified: 1 });
      await repos.codes.clearResetToken(row.id);
      await sessions.destroyForUser(user.id); // every device is logged out
      return { ok: true };
    },
    async changePassword(user, { current, next }, currentSessionId) {
      const full = await repos.users.byId(user.id);
      if (full.password_hash && !(await verifyPassword(String(current || ''), full.password_hash))) throw bad('wrong_password', 'Your current password is not right.');
      const p = validPassword(next);
      await repos.users.update(user.id, { password_hash: await hashPassword(p) });
      await sessions.destroyForUser(user.id, currentSessionId);
      return { ok: true };
    },
    async deleteAccount(user, { password, confirm }) {
      const full = await repos.users.byId(user.id);
      if (full.password_hash) { if (!(await verifyPassword(String(password || ''), full.password_hash))) throw bad('wrong_password', 'Your password is not right.'); }
      else if (String(confirm || '').toUpperCase() !== 'DELETE') throw bad('confirm_required', 'Type DELETE to confirm.');
      if (full.role === 'admin' && (await repos.users.list({ limit: 1000 })).rows.filter((u) => u.role === 'admin').length < 2) throw bad('last_admin', 'You are the only admin. Make another admin first.');
      await sessions.destroyForUser(user.id);
      await repos.users.delete(user.id);
      return { ok: true };
    },
    async updateProfile(user, { name }) { return repos.users.update(user.id, { name: validName(name) }); },

    // Firebase verifies the password/Google identity and sends verification
    // emails. Professor UI still owns the user record, role and backend session.
    async firebaseSignIn(identity, { name } = {}) {
      const email = validEmail(identity.email);
      const uid = String(identity.uid || '');
      if (!uid || uid.length > 128) throw bad('firebase_invalid', 'Firebase sign-in could not be verified. Please try again.');
      if (email === config.demo.email) throw conflict('reserved_email', 'That address is reserved.');
      if (identity.provider === 'google.com' && !identity.emailVerified) throw bad('google_unverified', 'Your Google email is not verified.');

      let user = await repos.users.byFirebaseUid(uid);
      if (!user && identity.googleId) user = await repos.users.byGoogleId(identity.googleId);
      if (!user) user = await repos.users.byEmail(email);

      if (user) {
        if (user.email === config.demo.email) throw conflict('reserved_email', 'That address is reserved.');
        if (user.status !== 'active') throw forbidden('account_suspended', 'This account is suspended. Contact support.');
        if (user.firebase_uid && user.firebase_uid !== uid) throw conflict('account_link_conflict', 'This email is already linked to a different sign-in account. Contact support.');
        if (identity.googleId) {
          if (user.google_id && user.google_id !== identity.googleId) throw conflict('account_link_conflict', 'This account is linked to a different Google account. Contact support.');
          const other = await repos.users.byGoogleId(identity.googleId);
          if (other && other.id !== user.id) throw conflict('account_link_conflict', 'That Google account is already linked elsewhere. Contact support.');
        }
        if (!identity.emailVerified) {
          // An unverified email proves nothing about an existing local account.
          // Only the same Firebase UID may return to its own pending account.
          if (!user.firebase_uid) throw conflict('email_taken', 'An account with this email already exists. Log in with your existing password.');
          return { user, needsVerification: true };
        }
        if (user.email !== email) {
          const other = await repos.users.byEmail(email);
          if (other && other.id !== user.id) throw conflict('account_link_conflict', 'That email belongs to another account. Contact support.');
        }
        const patch = { firebase_uid: uid, email_verified: 1, last_login_at: new Date().toISOString() };
        if (user.email !== email) patch.email = email;
        if (identity.googleId) patch.google_id = identity.googleId;
        user = await repos.users.update(user.id, patch);
      } else {
        const candidates = [name, identity.name, email.split('@')[0], 'Professor UI User'];
        let displayName = 'Professor UI User';
        for (const candidate of candidates) {
          try { if (candidate) { displayName = validName(candidate); break; } } catch { /* try the next safe display name */ }
        }
        try {
          user = await repos.users.create({ email, name: displayName, firebaseUid: uid, emailVerified: !!identity.emailVerified, googleId: identity.googleId || null });
        } catch (error) {
          // A second device can complete the same first sign-in concurrently.
          // Re-read the unique identity instead of creating a duplicate account.
          if (!(await repos.users.byFirebaseUid(uid)) && !(await repos.users.byEmail(email))) throw error;
          return api.firebaseSignIn(identity, { name });
        }
        if (identity.emailVerified) user = await repos.users.update(user.id, { last_login_at: new Date().toISOString() });
      }
      return { user, needsVerification: !identity.emailVerified };
    },

    // ---- Google OAuth2 (authorization code flow) ----
    googleEnabled: () => !!(config.google.clientId && config.google.clientSecret),
    googleUrl(state) {
      const q = new URLSearchParams({ client_id: config.google.clientId, redirect_uri: `${config.appUrl}/api/auth/google/callback`, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
      return `${config.google.authUrl}?${q}`;
    },
    async googleCallback(code) {
      const tokenRes = await fetch(config.google.tokenUrl, {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: config.google.clientId, client_secret: config.google.clientSecret, redirect_uri: `${config.appUrl}/api/auth/google/callback`, grant_type: 'authorization_code' }),
      });
      if (!tokenRes.ok) throw bad('google_failed', 'Google did not accept the sign-in. Please try again.');
      const tok = await tokenRes.json();
      const infoRes = await fetch(config.google.userInfoUrl, { headers: { authorization: `Bearer ${tok.access_token}` } });
      if (!infoRes.ok) throw bad('google_failed', 'Could not read your Google profile.');
      const info = await infoRes.json();
      if (!info.sub || !info.email) throw bad('google_failed', 'Google did not share an email address.');
      const email = String(info.email).toLowerCase();
      if (email === config.demo.email) throw bad('google_failed', 'That address is reserved.');
      let user = await repos.users.byGoogleId(info.sub);
      if (!user) {
        user = await repos.users.byEmail(email);
        if (user) {
          // Link by email. Only trust it when Google says the email is verified.
          if (!info.email_verified) throw bad('google_unverified', 'Your Google email is not verified.');
          user = await repos.users.update(user.id, { google_id: info.sub, email_verified: 1 });
        } else {
          user = await repos.users.create({ email, name: (info.name || email.split('@')[0]).slice(0, 60), googleId: info.sub, emailVerified: !!info.email_verified });
        }
      }
      if (user.status !== 'active') throw forbidden('account_suspended', 'This account is suspended. Contact support.');
      await repos.users.update(user.id, { last_login_at: new Date().toISOString() });
      return repos.users.byId(user.id);
    },
    async ensureAdmin({ email, password, name = 'Admin' }) {
      const e = validEmail(email);
      if (e === config.demo.email) throw bad('reserved_email', 'The demo address cannot be an admin.');
      let u = await repos.users.byEmail(e);
      const hash = await hashPassword(validPassword(password));
      if (u) u = await repos.users.update(u.id, { role: 'admin', email_verified: 1, password_hash: hash, status: 'active' });
      else u = await repos.users.create({ email: e, name, passwordHash: hash, role: 'admin', emailVerified: true });
      return u;
    },
  };
  return api;
}
module.exports = { create, validEmail, validName, validPassword };
