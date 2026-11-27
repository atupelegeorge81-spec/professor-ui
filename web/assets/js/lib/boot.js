// Runs on every page: header state, mobile menu, footer year, reveals, tilt, counters, previews, save buttons.
import { $, $$, esc, on, cfg, initials } from './dom.js?v=20261107-pack2';
import { api } from './api.js?v=20261107-pack2';
import { icon } from './icons.js?v=20261107-pack2';
import { hydratePreviews, cleanupPreviews } from './preview.js?v=20261107-pack2';
import { toast } from './ui.js?v=20261107-pack2';
import { navigate } from './navigate.js?v=20261107-pack2';
import { motionAllowed } from './motion.js?v=20261107-pack2';
import { watchPasswordFields } from './password-field.js?v=20261107-pack2';

let userP;
export const getUser = (force = false) => (userP && !force ? userP : (userP = api.get('/api/auth/me').then((r) => r.user).catch(() => null)));

const reveal = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px', threshold: 0.05 }) : null;

export function fx(root = document) {
  $$('.reveal:not([data-seen])', root).forEach((el, i) => { el.dataset.seen = '1'; el.style.setProperty('--d', `${Math.min(i % 4, 3) * 70}ms`); reveal ? reveal.observe(el) : el.classList.add('in'); });
  hydratePreviews(root);
  $$('[data-count]:not([data-counted])', root).forEach((el) => {
    el.dataset.counted = '1'; const to = Number(el.dataset.count); const fmt = el.dataset.fmt;
    const fmtv = (v) => (fmt === 'money' ? `${cfg.currency} ${Math.round(v).toLocaleString('en-US')}` : Math.round(v).toLocaleString('en-US'));
    if (!motionAllowed() || !to) { el.textContent = fmtv(to); return; }
    const t0 = performance.now(); const dur = 900;
    const tick = (t) => { if (!el.isConnected) return; if (!motionAllowed()) { el.textContent = fmtv(to); return; } const p = Math.min(1, (t - t0) / dur); el.textContent = fmtv(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}

export function cleanupFX(root) {
  if (root.matches?.('.reveal')) reveal?.unobserve(root);
  root.querySelectorAll('.reveal').forEach((el) => reveal?.unobserve(el));
  cleanupPreviews(root);
}

// Subtle 3D tilt that follows the pointer (mouse only).
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || !motionAllowed()) return;
  const c = e.target.closest && e.target.closest('[data-tilt]'); if (!c) return;
  const r = c.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5;
  c.style.setProperty('--ty', `${(x * 5).toFixed(2)}deg`); c.style.setProperty('--tx', `${(-y * 5).toFixed(2)}deg`);
});
document.addEventListener('pointerout', (e) => { const c = e.target.closest && e.target.closest('[data-tilt]'); if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--ty', '0deg'); c.style.setProperty('--tx', '0deg'); } });
if (matchMedia('(hover: none)').matches) document.documentElement.classList.add('touch');

// Save / unsave from any card. Logged-out visitors are sent to log in and come back.
on(document, 'click', '[data-save]', async (e, btn) => {
  e.preventDefault(); e.stopPropagation();
  const user = await getUser();
  if (!btn.isConnected) return;
  if (!user) { navigate(`/login?next=${encodeURIComponent(location.pathname)}`); return; }
  if (user.readOnlyDemo) { toast('Demo access is read-only. Exit demo to save items.', 'bad'); return; }
  const was = btn.getAttribute('aria-pressed') === 'true';
  try {
    await (was ? api.del : api.post)(`/api/assets/${btn.dataset.save}/save`);
    if (!btn.isConnected) return;
    btn.setAttribute('aria-pressed', String(!was)); btn.setAttribute('aria-label', was ? 'Save for later' : 'Remove from saved');
    toast(was ? 'Removed from saved' : 'Saved to your library');
    btn.dispatchEvent(new CustomEvent('saved-change', { bubbles: true, detail: { slug: btn.dataset.save, saved: !was } }));
  } catch (err) { if (btn.isConnected) toast(err.message, 'bad'); }
});

function header(user, scope) {
  const slot = $('#hdr-actions'); if (!slot) return;
  const mobile = $('#mobile-nav');
  if (!user) {
    slot.innerHTML = `<a class="btn btn-ghost" href="/login">Log in</a><a class="btn btn-primary" href="/signup">Sign up</a>`;
    if (mobile) mobile.insertAdjacentHTML('beforeend', `<a class="btn btn-primary btn-block" href="/signup">Create account</a><a class="btn btn-block" href="/login">Log in</a>`);
  } else {
    const admin = user.role === 'admin' && !user.readOnlyDemo;
    // The admin is the store owner: they never buy, so the member screens (library, purchases, saved, dashboard) and Help are not shown to them.
    const items = admin
      ? `<a href="/admin" role="menuitem">Admin dashboard</a><a href="/admin/assets/new" role="menuitem">Add an asset</a><a href="/explore" role="menuitem">View the store</a><a href="/dashboard/settings" role="menuitem">Settings</a>`
      : `<a href="/dashboard/library" role="menuitem">My library</a>${cfg.paidEnabled ? '<a href="/dashboard/purchases" role="menuitem">Purchases</a>' : ''}<a href="/dashboard/saved" role="menuitem">Saved</a><a href="/dashboard/settings" role="menuitem">Settings</a>${user.role === 'admin' ? '<hr><a href="/admin" role="menuitem">Admin dashboard</a>' : ''}`;
    slot.innerHTML = `<div class="user-menu"><button class="avatar" id="um-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu">${esc(initials(user.name))}</button>
      <div class="menu-pop" id="um-pop" role="menu" hidden><div class="who"><b>${esc(user.name)}</b><span>${user.readOnlyDemo ? 'Shared read-only demo' : esc(user.email)}</span></div>
      ${items}<hr><button id="logout" role="menuitem">Log out</button></div></div>`;
    if (mobile) { mobile.querySelectorAll('[data-who]').forEach((n) => n.remove()); mobile.insertAdjacentHTML('beforeend', admin
      ? `<a href="/admin" data-who>Admin dashboard</a><a href="/admin/assets/new" data-who>Add an asset</a><button class="btn btn-block" id="logout-m" data-who>Log out</button>`
      : `<a href="/dashboard/library" data-who>My library</a><a href="/dashboard" data-who>Dashboard</a>${user.role === 'admin' ? '<a href="/admin" data-who>Admin</a>' : ''}<button class="btn btn-block" id="logout-m" data-who>Log out</button>`); }
    // Nothing can be bought while paid items are switched off, so every link to
    // the purchase screens is taken out of the page instead of leading to a 404.
    if (!cfg.paidEnabled) document.querySelectorAll('[data-paid-only], a[href="/dashboard/purchases"], a[href="/dashboard/billing"], a[href^="/checkout/"]').forEach((n) => n.remove());
    if (admin) document.querySelectorAll('a[href="/help"], a[href="/dashboard/library"][data-foot], .foot-member').forEach((n) => n.remove());
    const btn = $('#um-btn'), pop = $('#um-pop');
    const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); const open = pop.hidden; pop.hidden = !open; btn.setAttribute('aria-expanded', String(open)); });
    const opts = scope?.signal ? { signal: scope.signal } : undefined;
    document.addEventListener('click', close, opts);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { close(); btn.focus(); } }, opts);
  }
  const out = async () => {
    try { await api.post('/api/auth/logout'); } catch { /* already out */ }
    if (cfg.firebase && cfg.firebase.enabled) {
      try { const { logoutFirebase } = await import('./firebase-flow.js?v=20261107-pack2'); await logoutFirebase(); } catch { /* backend logout is already complete */ }
    }
    // Reset Firebase's popup/gapi runtime as well as the persisted user. Soft
    // navigation keeps that runtime alive and can poison the next popup attempt.
    if (!scope?.signal.aborted) location.assign('/');
  };
  $('#logout') && $('#logout').addEventListener('click', out); $('#logout-m') && $('#logout-m').addEventListener('click', out);
  slot.classList.add('ready');
}

function demoNotice(user) {
  if (!user?.readOnlyDemo || $('#demo-notice')) return;
  const notice = document.createElement('section');
  notice.id = 'demo-notice'; notice.className = 'demo-notice'; notice.setAttribute('aria-label', 'Demo account');
  notice.innerHTML = `<div class="container demo-notice-inner"><div><b>Demo account</b><span>Read-only sample · no purchases, downloads or account changes</span></div>
    <div class="demo-actions"><button type="button" class="btn btn-sm" data-demo-exit="login">Exit demo</button><button type="button" class="btn btn-sm btn-primary" data-demo-exit="admin">Admin sign in</button></div></div>`;
  const main = $('#main'); if (main) main.before(notice); else document.body.prepend(notice);
  notice.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-demo-exit]'); if (!btn) return;
    btn.disabled = true;
    try { await api.post('/api/auth/logout'); if (btn.isConnected) navigate(btn.dataset.demoExit === 'admin' ? '/login?next=%2Fadmin' : '/login'); }
    catch { if (btn.isConnected) { btn.disabled = false; toast('Could not exit demo. Please try again.', 'bad'); } }
  });
}

function mobileMenu(scope) {
  const b = $('#menu-btn'), m = $('#mobile-nav'); if (!b || !m) return;
  // The floating header pill can sit lower than the CSS default (for example under the production preview notice),
  // so the panel is measured against the header's real bottom edge to avoid a strip of page content showing through.
  const place = () => {
    const head = document.querySelector('.site-header');
    const pill = document.querySelector('.site-header .bar') || head;
    if (!pill) return;
    const bottom = Math.round(pill.getBoundingClientRect().bottom);
    m.style.top = `${bottom}px`;
  };
  const setOpen = (open) => {
    if (open) place();
    m.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.innerHTML = icon(open ? 'x' : 'menu'); document.body.style.overflow = open ? 'hidden' : '';
  };
  window.addEventListener('resize', () => { if (!m.hidden) place(); }, scope?.signal ? { signal: scope.signal } : undefined);
  b.addEventListener('click', () => setOpen(m.hidden));
  m.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !m.hidden) { setOpen(false); b.focus(); } }, scope?.signal ? { signal: scope.signal } : undefined);
}

function markNav(user) {
  const path = location.pathname;
  $$('.nav a').forEach((a) => { if (a.pathname === path || (a.pathname.length > 1 && path.startsWith(a.pathname + '/'))) a.setAttribute('aria-current', 'page'); });
  const k = document.body.dataset.dash;
  if (k) $$(`[data-k="${k}"]`).forEach((a) => a.setAttribute('aria-current', 'page'));
  if (user) { const n = $('#side-name'); if (n) n.textContent = user.name; const m = $('#side-mail'); if (m) m.textContent = user.readOnlyDemo ? 'Shared read-only demo' : user.email; const av = $('#side-av'); if (av) av.textContent = initials(user.name); }
}

export async function boot({ requireUser = false, requireAdmin = false, scope = null } = {}) {
  const page = scope?.root || document.body;
  watchPasswordFields(page, scope);
  document.documentElement.classList.remove('no-js');
  if (cfg.env === 'production' && (cfg.signupAvailable === false || cfg.checkoutAvailable === false) && !document.getElementById('preview-notice')) {
    const notice = document.createElement('div');
    notice.id = 'preview-notice'; notice.className = 'preview-notice'; notice.setAttribute('role', 'status');
    const unavailable = [cfg.signupAvailable === false && 'account creation', cfg.checkoutAvailable === false && 'paid checkout'].filter(Boolean).join(' and ');
    notice.textContent = `Preview mode — ${unavailable} ${unavailable.includes(' and ') ? 'are' : 'is'} unavailable. You can browse projects, open available previews and inspect code samples.`;
    document.body.prepend(notice);
  }
  const y = $('#year'); if (y) y.textContent = new Date().getFullYear();
  mobileMenu(scope); fx();
  // A soft navigation does not reload the module; refresh auth state each time
  // so login/logout and expired sessions are immediately reflected in the UI.
  const user = await getUser(true);
  if (scope?.signal.aborted || !page.isConnected) return null;
  demoNotice(user); header(user, scope); markNav(user);
  if (user && user.role === 'admin' && !user.readOnlyDemo && /^\/dashboard(\/(library|purchases|saved|billing))?\/?$/.test(location.pathname)) { navigate('/admin', { replace: true }); return null; }
  if (requireUser && !user) { navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true }); return null; }
  if (requireAdmin && (!user || user.readOnlyDemo || user.role !== 'admin')) { navigate('/login', { replace: true }); return null; }
  return user;
}
