'use strict';
const { notFound } = require('../util/errors');
const { verifyToken } = require('../util/crypto');
const { mimeOf } = require('../http/static');
const { publicConfig: firebaseConfig } = require('../services/firebase');

module.exports = function register(r, d) {
  const { config, repos, storage, services: { catalog, auth } } = d;
  const previewCsp = "sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'none'; frame-ancestors 'self'";

  r.get('/api/health', async (ctx) => {
    const db = await d.db.ping().then(() => ({ ok: true, driver: d.db.dialect })).catch((e) => ({ ok: false, driver: d.db.dialect, error: 'unreachable' }));
    const st = await storage.health().then((h) => ({ ok: !!h.ok, driver: storage.driver })).catch(() => ({ ok: false, driver: storage.driver, error: 'unreachable' }));
    const ok = db.ok && st.ok;
    ctx.res.setHeader('Cache-Control', 'no-store');
    ctx.json({ ok, time: new Date().toISOString(), database: db, storage: st, email: { driver: d.mailer.driver }, payment: { driver: d.payments.name }, google: { configured: auth.googleEnabled() || config.firebase.enabled } }, ok ? 200 : 503);
  });

  r.get('/api/config', async (ctx) => {
    const name = (await repos.settings.get('store.name')) || config.store.name;
    ctx.json({ storeName: name, currency: config.store.currency, minorUnits: config.store.minorUnits, google: auth.googleEnabled(), firebase: firebaseConfig(config), demo: config.demo.enabled, devMailbox: config.devMailbox, categories: catalog.CATEGORIES, licenses: catalog.LICENSES, paymentTest: d.payments.name === 'mock', checkoutAvailable: !config.production || d.payments.name !== 'mock', signupAvailable: config.firebase.enabled || !config.production || d.mailer.driver === 'smtp' });
  });

  // Local-driver signed download links.
  r.get('/storage/signed/:token', async (ctx) => {
    if (!['local', 'postgres'].includes(storage.driver)) throw notFound();
    const p = verifyToken(config.secret, ctx.params.token);
    if (!p || !p.k) throw notFound('This link has expired.');
    const { stream, size } = await storage.getStream(p.k);
    ctx.stream(stream, { 'Content-Type': 'application/zip', 'Content-Length': size, 'Content-Disposition': `attachment; filename="${(p.fn || 'download.zip').replace(/"/g, '')}"`, 'Cache-Control': 'private, no-store' });
  });

  // Public files: live previews (sandboxed) and covers.
  r.get('/p/:id/*rest', async (ctx) => {
    const key = `public/previews/${ctx.params.id}/${ctx.params.rest}`;
    if (/\.\./.test(key)) throw notFound();
    let f; try { f = await storage.getStream(key); } catch { throw notFound(); }
    ctx.stream(f.stream, { 'Content-Type': mimeOf(key), ...(f.size ? { 'Content-Length': f.size } : {}), 'Cache-Control': 'public, max-age=300', 'Content-Security-Policy': previewCsp, 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' });
  });
  r.get('/m/:id/:file', async (ctx) => {
    const key = `public/covers/${ctx.params.id}/${ctx.params.file}`;
    if (/\.\./.test(key)) throw notFound();
    const isVideo = /\.(mp4|webm)$/i.test(key);
    if (isVideo) {  // small files: answer Range requests (iPhone/Safari will not play a video without them)
      let buf; try { buf = await storage.get(key); } catch { throw notFound(); }
      const h = { 'Content-Type': mimeOf(key), 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' };
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(ctx.req.headers.range || ''));
      if (m && (m[1] !== '' || m[2] !== '')) {
        let a = m[1] === '' ? Math.max(0, buf.length - Number(m[2])) : Number(m[1]); let b = m[1] === '' || m[2] === '' ? buf.length - 1 : Math.min(Number(m[2]), buf.length - 1);
        if (a > b || a >= buf.length) return ctx.send(416, '', { ...h, 'Content-Range': `bytes */${buf.length}` });
        return ctx.send(206, buf.subarray(a, b + 1), { ...h, 'Content-Range': `bytes ${a}-${b}/${buf.length}`, 'Content-Length': b - a + 1 });
      }
      return ctx.send(200, buf, { ...h, 'Content-Length': buf.length });
    }
    let f; try { f = await storage.getStream(key); } catch { throw notFound(); }
    ctx.stream(f.stream, { 'Content-Type': mimeOf(key), ...(f.size ? { 'Content-Length': f.size } : {}), 'Cache-Control': 'public, max-age=86400' });
  });

  // Dev mailbox (never in production).
  if (config.devMailbox || config.env === 'test') {
    r.get('/api/dev/mailbox', async (ctx) => ctx.json({ messages: (await repos.mailbox.list(50)).map((m) => ({ id: m.id, to: m.to, subject: m.subject, text: m.text, createdAt: m.createdAt })) }));
    r.get('/api/dev/mailbox/:id', async (ctx) => { const m = await repos.mailbox.get(ctx.params.id); if (!m) throw notFound(); ctx.send(200, m.html, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'" }); });
    r.delete('/api/dev/mailbox', async (ctx) => { await repos.mailbox.clear(); ctx.json({ ok: true }); });
  }
};
