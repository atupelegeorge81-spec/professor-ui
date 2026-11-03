'use strict';
const { bad, HttpError } = require('../util/errors');
const { randomToken, safeEqual } = require('../util/crypto');
const { requireUser } = require('../http/middleware');

module.exports = function register(r, d) {
  const { config, repos, services: { auth }, limiter } = d;
  const ipKey = (c) => c.ip;
  const ipEmail = (c) => `${c.ip}:${String(c.body.email || '').toLowerCase()}`;

  const login = async (ctx, user) => {
    const token = await auth.startSession(user, ctx);
    const ttlMs = user.is_demo && user.email === config.demo.email ? config.demo.sessionTtlMs : config.authLimits.sessionTtlMs;
    ctx.setCookie('pui_sid', token, { maxAge: ttlMs / 1000, secure: config.secure });
    ctx.user = repos.users.pub(user);
  };

  r.get('/api/auth/me', async (ctx) => ctx.json({ user: ctx.user, google: auth.googleEnabled(), firebase: config.firebase.enabled }));

  r.post('/api/auth/firebase', limiter('firebase-auth', 30, 900e3, ipKey), async (ctx) => {
    if (!config.firebase.enabled) throw new HttpError(501, 'firebase_not_configured', 'Firebase sign-in is not configured yet.');
    const identity = await d.firebase.verifyIdToken(ctx.body.idToken);
    const out = await auth.firebaseSignIn(identity, { name: ctx.body.name, intent: ctx.body.intent });
    if (out.needsVerification) return ctx.json({ ok: true, needsVerification: true, email: out.user.email, user: repos.users.pub(out.user) });
    await login(ctx, out.user);
    ctx.json({ ok: true, needsVerification: false, user: ctx.user });
  });

  r.post('/api/auth/signup', limiter('signup', 10, 3600e3, ipKey), async (ctx) => {
    if (config.production && d.mailer.driver !== 'smtp') throw new HttpError(503, 'email_unavailable', 'Sign-up is temporarily unavailable while email delivery is being configured.');
    const out = await auth.signup(ctx.body);
    ctx.json({ ok: true, ...out, message: out.emailSent ? 'We sent a 6 digit code to your email.' : 'Your account is created, but we could not send the email yet. Press Resend to try again.' }, 201);
  });

  r.post('/api/auth/verify-email', limiter('verify', 30, 900e3, ipKey), async (ctx) => {
    const user = await auth.verifyEmail(ctx.body);
    await login(ctx, user);
    ctx.json({ ok: true, user: ctx.user });
  });

  r.post('/api/auth/resend-code', limiter('resend', 12, 3600e3, ipKey), async (ctx) => {
    if (config.production && d.mailer.driver !== 'smtp') throw new HttpError(503, 'email_unavailable', 'Email delivery is not configured yet.');
    const out = await auth.resendCode({ email: ctx.body.email, purpose: ctx.body.purpose });
    ctx.json({ ok: true, cooldown: out.cooldown });
  });

  // Public, opt-in, member-only preview. The identity has no password or OAuth
  // link; separate short-lived sessions are rate-limited per IP and globally.
  r.post('/api/auth/demo', limiter('demo-ip', 20, 900e3, ipKey), limiter('demo-global', 300, 900e3, () => 'all'), async (ctx) => {
    if (ctx.user) throw new HttpError(409, 'already_signed_in', 'Please log out before opening the demo.');
    const user = await auth.demoUser();
    await login(ctx, user);
    ctx.json({ ok: true, user: ctx.user });
  });

  r.post('/api/auth/login', limiter('login', 10, 900e3, ipEmail), limiter('login-ip', 40, 900e3, ipKey), async (ctx) => {
    const user = await auth.login(ctx.body);
    await login(ctx, user);
    ctx.json({ ok: true, user: ctx.user, needsVerification: !user.email_verified });
  });

  r.post('/api/auth/logout', async (ctx) => {
    if (ctx.sessionToken) await d.sessions.destroy(ctx.sessionToken);
    ctx.clearCookie('pui_sid');
    ctx.user = null;
    ctx.json({ ok: true });
  });

  r.post('/api/auth/forgot', limiter('forgot', 8, 3600e3, ipKey), async (ctx) => {
    if (config.production && d.mailer.driver !== 'smtp') throw new HttpError(503, 'email_unavailable', 'Password reset is temporarily unavailable while email delivery is being configured.');
    const out = await auth.forgot(ctx.body);
    ctx.json({ ok: true, cooldown: out.cooldown, message: 'If that email has an account, we sent a code.' });
  });
  r.post('/api/auth/forgot/verify', limiter('forgot-verify', 30, 900e3, ipKey), async (ctx) => ctx.json({ ok: true, ...(await auth.forgotVerify(ctx.body)) }));
  r.post('/api/auth/reset', limiter('reset', 15, 900e3, ipKey), async (ctx) => ctx.json({ ok: true, ...(await auth.reset(ctx.body)) }));

  // ---- Google ----
  r.get('/api/auth/google', async (ctx) => {
    if (!auth.googleEnabled()) throw new HttpError(501, 'google_not_configured', 'Google sign-in not configured yet.');
    const state = randomToken(16);
    ctx.setCookie('pui_oauth', state, { maxAge: 600, secure: config.secure });
    const next = ctx.query.next && /^\/[^/\\]/.test(ctx.query.next) ? ctx.query.next : '/dashboard';
    ctx.setCookie('pui_next', next, { maxAge: 600, secure: config.secure });
    ctx.redirect(auth.googleUrl(state));
  });
  r.get('/api/auth/google/callback', async (ctx) => {
    if (!auth.googleEnabled()) throw new HttpError(501, 'google_not_configured', 'Google sign-in not configured yet.');
    const { code, state, error } = ctx.query;
    const next = /^\/[^/\\]/.test(ctx.cookies.pui_next || '') ? ctx.cookies.pui_next : '/dashboard';
    ctx.clearCookie('pui_oauth'); ctx.clearCookie('pui_next');
    if (error) return ctx.redirect(`/login?error=${encodeURIComponent('Google sign-in was cancelled.')}`);
    if (!code || !state || !ctx.cookies.pui_oauth || !safeEqual(state, ctx.cookies.pui_oauth)) return ctx.redirect(`/login?error=${encodeURIComponent('Google sign-in could not be checked. Please try again.')}`);
    try {
      const user = await auth.googleCallback(code);
      await login(ctx, user);
      ctx.redirect(next);
    } catch (e) { ctx.redirect(`/login?error=${encodeURIComponent(e.message || 'Google sign-in failed.')}`); }
  });
};
