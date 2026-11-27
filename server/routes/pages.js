'use strict';
// Server-rendered shell for the static pages in web/pages (front matter + layout + includes). Data comes from the JSON API.
const fs = require('node:fs');
const path = require('node:path');
const { publicConfig: firebaseConfig } = require('../services/firebase');

const PAGES = [
  ['/', 'home'], ['/explore', 'explore'], ['/c/:category', 'category'], ['/asset/:slug', 'asset'],
  ['/signup', 'signup'], ['/login', 'login'], ['/verify-email', 'verify-email'], ['/forgot-password', 'forgot-password'], ['/reset-password', 'reset-password'],
  ['/checkout/:slug', 'checkout'], ['/success/:number', 'success'],
  ['/dashboard', 'dashboard'], ['/dashboard/library', 'library'], ['/dashboard/purchases', 'purchases'], ['/dashboard/saved', 'saved'], ['/dashboard/billing', 'billing'], ['/dashboard/settings', 'settings'], ['/dashboard/invoice/:number', 'invoice'],
  ['/admin', 'admin'], ['/admin/assets', 'admin-assets'], ['/admin/assets/new', 'admin-asset-edit'], ['/admin/assets/:id/edit', 'admin-asset-edit'], ['/admin/orders', 'admin-orders'], ['/admin/users', 'admin-users'], ['/admin/reviews', 'admin-reviews'], ['/admin/settings', 'admin-settings'],
  ['/help', 'help'], ['/license', 'license'], ['/terms', 'terms'], ['/privacy', 'privacy'],
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = function register(r, d) {
  const { config, repos } = d;
  const cache = new Map();
  const read = (rel) => {
    const f = path.join(config.web, rel);
    if (!config.production) return fs.readFileSync(f, 'utf8');
    if (!cache.has(f)) cache.set(f, fs.readFileSync(f, 'utf8'));
    return cache.get(f);
  };
  const exists = (rel) => fs.existsSync(path.join(config.web, rel));

  function parsePage(name) {
    const raw = read(`pages/${name}.html`);
    const m = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
    const meta = {};
    if (m) m[1].split('\n').forEach((l) => { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
    return { meta, body: m ? raw.slice(m[0].length) : raw };
  }

  // Paid items are switched off: the pages that only exist to take money are
  // closed, including the ones linked from old emails and receipts. Their code
  // and templates stay in the repository for when PAID_ENABLED is turned on.
  const PAID_PAGES = new Set(['checkout', 'success', 'billing', 'invoice', 'purchases']);

  async function render(name, ctx, status = 200) {
    if (!config.payment.enabled && PAID_PAGES.has(name)) return render('404', ctx, 404);
    const { meta, body } = parsePage(name);
    const layout = meta.layout || 'public';
    const storeName = (await repos.settings.get('store.name')) || config.store.name;
    const cfg = { storeName, currency: config.store.currency, minorUnits: config.store.minorUnits, google: d.services.auth.googleEnabled(), firebase: firebaseConfig(config), demo: config.demo.enabled, devMailbox: config.devMailbox, categories: d.services.catalog.CATEGORIES, licenses: d.services.catalog.LICENSES, paidEnabled: config.payment.enabled, paymentTest: config.payment.enabled && d.payments.name === 'mock', checkoutAvailable: config.payment.enabled && (!config.production || d.payments.name !== 'mock'), signupAvailable: config.firebase.enabled || !config.production || d.mailer.driver === 'smtp', env: config.env, supportEmail: (await repos.settings.get('store.supportEmail')) || '' };
    const vars = { title: meta.title ? `${meta.title} · ${storeName}` : storeName, desc: meta.desc || 'Source code for developers. Live previews, real files, instant downloads.', storeName, script: meta.script || name, nav: meta.nav || '', dash: meta.dash || '', heading: meta.heading || meta.title || '', page: name, config: JSON.stringify(cfg).replace(/</g, '\\u003c') };
    const inc = (s) => s.replace(/\{\{>\s*([\w-]+)\s*\}\}/g, (_, n) => (exists(`layouts/_${n}.html`) ? inc(read(`layouts/_${n}.html`)) : ''));
    let html = inc(read(`layouts/${layout}.html`)).replace('{{{content}}}', () => body);
    html = html.replace(/\{\{\{(\w+)\}\}\}/g, (_, k) => vars[k] ?? '').replace(/\{\{(\w+)\}\}/g, (_, k) => esc(vars[k] ?? ''));
    // JSON config is already escaped for script context
    html = html.replace('__PUI_CONFIG__', () => vars.config);
    ctx.send(status, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  }

  for (const [route, name] of PAGES) {
    r.get(route, async (ctx) => {
      const { meta } = parsePage(name);
      const needs = meta.auth || 'none';
      if (needs !== 'none') {
        if (!ctx.user) return ctx.redirect(`/login?next=${encodeURIComponent(ctx.url.pathname)}`);
        if (needs === 'admin' && (ctx.user.readOnlyDemo || ctx.user.role !== 'admin')) return render('403', ctx, 403);
      }
      if (route === '/c/:category' && !d.services.catalog.CATEGORIES.some((c) => c.id === ctx.params.category)) return render('404', ctx, 404);
      if (route === '/asset/:slug') {
        const a = await repos.assets.bySlug(ctx.params.slug);
        if (!a || (a.status !== 'published' && !(ctx.user && ctx.user.role === 'admin'))) return render('404', ctx, 404);
        // Paid items are switched off: their page is a 404, exactly like the API.
        if (!config.payment.enabled && !a.isFree && !(ctx.user && ctx.user.role === 'admin')) return render('404', ctx, 404);
      }
      return render(name, ctx);
    });
  }
  if (config.devMailbox || config.env === 'test') r.get('/dev/mailbox', async (ctx) => render('dev-mailbox', ctx));
  if (config.devMailbox || config.env === 'test' || config.env === 'development') r.get('/dev/states', async (ctx) => render('dev-states', ctx));
  r.render = render;
};
