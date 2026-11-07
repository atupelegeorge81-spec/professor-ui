'use strict';
const http = require('node:http');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const path = require('node:path');

const { build: buildConfig } = require('./config');
const { Router } = require('./http/router');
const { parseBody } = require('./http/body');
const cookies = require('./http/cookies');
const { serveFile } = require('./http/static');
const { HttpError } = require('./util/errors');
const { randomToken, safeEqual } = require('./util/crypto');

function createApp(overrides = {}) {
  const config = overrides.config || buildConfig(overrides);
  const db = require('./db').create(config);
  const repos = require('./repos')(db);
  const storage = require('./storage').create(config, db);
  const mailer = require('./mail').create(config, repos);
  const payments = require('./payments').create(config, repos);
  const sessions = require('./services/sessions').create(config, repos);
  const rl = require('./services/rateLimit').create(config, repos);

  const auth = require('./services/auth').create({ config, repos, sessions, mailer });
  const firebase = require('./services/firebase').create(config);
  const catalog = require('./services/catalog').create({ config, repos, storage });
  const commerce = require('./services/commerce').create({ config, repos, payments, mailer });
  const downloads = require('./services/downloads').create({ config, repos, storage });
  const admin = require('./services/admin').create({ config, repos, storage, catalog, db });
  const cover = require('./services/cover').create({ config, repos, storage });
  const services = { auth, catalog, commerce, downloads, admin, cover };

  const router = new Router();
  const deps = { config, db, repos, storage, mailer, payments, sessions, services, firebase, limiter: rl.limiter, limiterStore: rl.store };
  for (const m of ['system', 'auth', 'catalog', 'me', 'admin']) require(`./routes/${m}`)(router, deps);
  require('./routes/pages')(router, deps);

  const firebaseOrigin = config.firebase.enabled && /^[a-z0-9.-]+$/i.test(config.firebase.authDomain) ? ` https://${config.firebase.authDomain}` : '';
  const firebaseConnect = config.firebase.enabled ? ' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com' : '';
  const firebaseScript = config.firebase.enabled ? ' https://apis.google.com' : '';
  const CSP = `default-src 'self'; script-src 'self'${firebaseScript}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; frame-src 'self'${firebaseOrigin}; connect-src 'self'${firebaseConnect}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;

  const firebaseProxy = require('./services/firebase-proxy').create({ config });
  async function handle(req, res) {
    const url = new URL(req.url, config.appUrl);
    if (firebaseProxy.matches(url.pathname)) return firebaseProxy.handle(req, res, url);   // Firebase helper pages: served as-is, outside our CSP/COOP
    const ctx = {
      req, res, url, pathname: url.pathname, method: req.method, query: Object.fromEntries(url.searchParams), params: {}, body: {}, files: [], rawBody: null,
      cookies: cookies.parse(req.headers.cookie), user: null, sessionId: null, sessionToken: null, extraHeaders: {}, config,
      ip: (process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']) ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : (req.socket.remoteAddress || '').replace(/^::ffff:/, ''),
      _cookies: [],
    };
    ctx.setCookie = (n, v, o) => ctx._cookies.push(cookies.serialize(n, v, o));
    ctx.clearCookie = (n) => ctx._cookies.push(cookies.serialize(n, '', { maxAge: 0, secure: config.secure }));
    const flush = () => { if (ctx._cookies.length && !res.headersSent) { res.setHeader('Set-Cookie', ctx._cookies); ctx._cookies = []; } };
    ctx.send = (status, body, headers = {}) => { flush(); res.writeHead(status, { 'Content-Length': Buffer.byteLength(body), ...headers }); res.end(req.method === 'HEAD' ? undefined : body); };
    ctx.json = (obj, status = 200) => { res.setHeader('Cache-Control', res.getHeader('Cache-Control') || 'no-store'); ctx.send(status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8' }); };
    ctx.redirect = (to, status = 302) => { flush(); res.writeHead(status, { Location: to }); res.end(); };
    ctx.stream = (stream, headers) => { flush(); res.writeHead(200, headers); if (req.method === 'HEAD') { stream.destroy(); return res.end(); } return pipeline(stream, res).catch(() => {}); };

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // Firebase popup auth needs a live opener reference on login/signup.
    // Keep the stricter policy everywhere else; no COEP/cross-origin isolation
    // features are used on these two public auth pages.
    res.setHeader('Cross-Origin-Opener-Policy', ['/login', '/signup'].includes(ctx.pathname) ? 'unsafe-none' : 'same-origin-allow-popups');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (config.secure && config.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (!/^\/(p)\//.test(ctx.pathname)) { res.setHeader('Content-Security-Policy', CSP); res.setHeader('X-Frame-Options', 'DENY'); }

    try {
      // CSRF cookie (double submit). Readable by our JS on purpose.
      if (!ctx.cookies.pui_csrf) { ctx.cookies.pui_csrf = randomToken(24); ctx.setCookie('pui_csrf', ctx.cookies.pui_csrf, { httpOnly: false, secure: config.secure, maxAge: 30 * 86400 }); }
      // Session
      const tok = ctx.cookies.pui_sid;
      if (tok) {
        const s = await sessions.get(tok);
        if (s) {
          const u = await repos.users.byId(s.userId);
          const badPublicDemo = u && u.email === config.demo.email && (!config.demo.enabled || !u.is_demo || u.role !== 'member' || !u.email_verified || !!u.password_hash || !!u.google_id);
          if (u && u.status === 'active' && !badPublicDemo) { ctx.user = repos.users.pub(u); ctx.sessionId = s.id; ctx.sessionToken = tok; }
          else { await sessions.destroy(tok); ctx.clearCookie('pui_sid'); }
        } else ctx.clearCookie('pui_sid');
      }

      // Static assets
      if (ctx.pathname.startsWith('/assets/') && (req.method === 'GET' || req.method === 'HEAD')) {
        flush();
        if (await serveFile(ctx, path.join(config.web, 'assets'), decodeURIComponent(ctx.pathname.slice(8)), { cache: config.production })) return;
        throw new HttpError(404, 'not_found', 'Not found.');
      }
      if (ctx.pathname === '/favicon.svg' || ctx.pathname === '/favicon.ico') { flush(); if (await serveFile(ctx, path.join(config.web, 'assets/img'), 'favicon.svg')) return; }

      const m = router.match(req.method, ctx.pathname);
      if (!m.route) {
        if (ctx.pathname.startsWith('/api/')) throw new HttpError(m.pathMatched ? 405 : 404, m.pathMatched ? 'method_not_allowed' : 'not_found', m.pathMatched ? 'Method not allowed.' : 'Not found.');
        if (req.method === 'GET' || req.method === 'HEAD') return await router.render('404', ctx, 404);
        throw new HttpError(404, 'not_found', 'Not found.');
      }
      ctx.params = m.params;

      const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      const isWebhook = ctx.pathname.startsWith('/api/webhooks/');
      if (unsafe) {
        if (!isWebhook) {
          const origin = req.headers.origin;
          if (origin) { try { if (new URL(origin).host !== req.headers.host) throw new Error('x'); } catch { throw new HttpError(403, 'bad_origin', 'Cross-site request blocked.'); } }
          const hdr = req.headers['x-csrf-token'];
          if (!hdr || !ctx.cookies.pui_csrf || !safeEqual(hdr, ctx.cookies.pui_csrf)) throw new HttpError(403, 'csrf', 'Your session check failed. Reload the page and try again.');
        }
        // The public demo is a shared identity: no request from it may change
        // account, commerce or customer data. Logout is the only exception.
        if (ctx.user && ctx.user.readOnlyDemo && !(req.method === 'POST' && ctx.pathname === '/api/auth/logout')) {
          throw new HttpError(403, 'demo_read_only', 'Demo access is read-only. Exit demo to use an account.');
        }
        await parseBody(ctx, config.limits);
      }

      const handlers = m.route.handlers;
      let i = 0;
      const next = async () => { const h = handlers[i++]; if (h) return h(ctx, next); };
      await next();
      if (!res.headersSent && !res.writableEnded) throw new Error(`Route ${ctx.pathname} sent no response`);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status >= 500) console.error(`[error] ${req.method} ${ctx.pathname}:`, e);
      if (res.headersSent) { res.destroy(); return; }
      const message = e instanceof HttpError ? e.message : 'Something went wrong on our side. Please try again.';
      if (ctx.pathname.startsWith('/api/') || req.headers.accept?.includes('application/json') || ctx.pathname.startsWith('/p/') || ctx.pathname.startsWith('/m/') || ctx.pathname.startsWith('/storage/')) {
        ctx.json({ error: { code: e.code || 'server_error', message, ...(e.extra || {}) } }, status);
      } else if (status === 404 && router.render) { try { await router.render('404', ctx, 404); } catch { ctx.send(404, 'Not found', { 'Content-Type': 'text/plain' }); } }
      else ctx.send(status, message, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
  }

  const server = http.createServer((req, res) => { handle(req, res).catch((e) => { console.error('[fatal]', e); try { res.destroy(); } catch { /* gone */ } }); });
  server.requestTimeout = 120000;
  return {
    config, db, repos, storage, mailer, payments, services, sessions, firebase, server, limiterStore: rl.store,
    handler: handle,
    async init() { const { migrate } = require('./db/migrate'); await migrate(db); return this; },
    listen(port = config.port, host = '127.0.0.1') { return new Promise((res) => server.listen(port, host, () => res(server.address().port))); },
    async close() { await new Promise((r) => server.close(r)); server.closeAllConnections?.(); await db.close(); },
  };
}
module.exports = { createApp };
