import { boot as pageBoot, fx as pageFx, getUser } from '../lib/boot.js?v=20261128-catalog';
import { api as pageApi } from '../lib/api.js?v=20261128-catalog';
import { $ as page$, $$ as page$$, esc, on as pageOn, money, date, dateTime, ago, num, catLabel, cfg, setBusy } from '../lib/dom.js?v=20261128-catalog';
import { icon } from '../lib/icons.js?v=20261128-catalog';
import { previewHTML } from '../lib/preview.js?v=20261128-catalog';
import { assetCard } from '../lib/cards.js?v=20261128-catalog';
import { barChart } from '../lib/charts.js?v=20261128-catalog';
import { toast as pageToast, confirmDialog, emptyState, errorState, statusPill, skeletonCards, skeletonRows } from '../lib/ui.js?v=20261128-catalog';
import { showError, fieldError } from '../lib/auth-ui.js?v=20261128-catalog';
import { retireDialog } from '../lib/motion.js?v=20261128-catalog';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const $$ = (selector, root = scope.root) => page$$(selector, root);
  const on = (root, event, selector, fn) => pageOn(root === document ? scope.root : root, event, selector, fn);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const fx = (root = scope.root) => { if (!scope.signal.aborted) pageFx(root); };
  const api = pageApi.withScope(scope);
  const toast = (...args) => { if (!scope.signal.aborted) pageToast(...args); };

// Member dashboard: one module, one view per page (data-view on #view).

const root = $('#view'); const view = root.dataset.view; let user = null;
const head = (title, sub, actions = '') => `<div class="dash-head"><div><h1 class="h-page" style="margin:0">${esc(title)}</h1>${sub ? `<p class="muted" style="margin-top:8px">${sub}</p>` : ''}</div>${actions}</div>`;
const fail = (e, retry) => { root.insertAdjacentHTML('beforeend', `<div style="margin-top:24px">${errorState({ body: e.message })}</div>`); root.querySelector('[data-retry]')?.addEventListener('click', retry); };

async function download(slug, btn) {
  btn?.setAttribute('aria-busy', 'true');
  try { const r = await api.get(`/api/assets/${encodeURIComponent(slug)}/download-url`); const u = new URL(r.url, location.origin); location.href = u.pathname.startsWith('/storage/signed/') ? u.pathname : u.href; toast('Downloading'); }
  catch (e) { toast(e.message, 'bad'); } finally { btn?.removeAttribute('aria-busy'); }
}
on(document, 'click', '[data-dl]', (e, b) => download(b.dataset.dl, b));

const libCard = (a) => `<article class="acard lcard acc-${esc(a.accent)} reveal">
  <a href="/asset/${esc(a.slug)}" class="stretch" aria-label="Open ${esc(a.title)}">${previewHTML(a)}</a>
  <div class="meta"><div class="top"><h3>${esc(a.title)}</h3><span class="pill ${a.source === 'free' ? 'pill-free' : 'pill-good'}">${a.source === 'demo' ? 'Sample' : a.source === 'free' || a.source === 'purchase' ? 'Free' : 'Granted'}</span></div>
  <p class="sub">${esc(catLabel(a.category))} · ${a.source === 'demo' ? 'sample catalogue item' : `added ${esc(date(a.addedAt))}`}</p>
  <div class="row lact">${a.source === 'demo' ? `<a class="btn btn-primary btn-sm grow" href="/asset/${esc(a.slug)}">Explore preview</a>` : `<button class="btn btn-primary btn-sm grow" data-dl="${esc(a.slug)}">${icon('download')}Download</button><a class="btn btn-sm" href="/asset/${esc(a.slug)}#code">View code</a>`}</div></div></article>`;

const views = {
  async overview() {
    root.innerHTML = head(`Hi, ${esc(user.name.split(' ')[0])}`, user.readOnlyDemo ? 'Explore a sample member dashboard. Nothing can be changed here.' : 'Here is what is in your account.') + `<div class="stats" id="stats">${'<div class="stat"><div class="skel" style="height:70px"></div></div>'.repeat(4)}</div><div id="ov-rest"></div>`;
    // /api/me/orders is closed while paid items are off, so it is not requested at
    // all. Each call also has its own fallback: a failed request must never leave
    // this page as empty skeletons.
    const empty = { items: [] };
    const [lib, ord, sav, pop] = await Promise.all([
      api.get('/api/me/library').catch(() => empty),
      cfg.paidEnabled ? api.get('/api/me/orders').catch(() => ({ orders: [] })) : Promise.resolve({ orders: [] }),
      api.get('/api/me/saved').catch(() => empty),
      api.get('/api/assets?limit=8&sort=popular').catch(() => empty),
    ]);
    const orders = (ord && ord.orders) || [];
    const paid = orders.filter((o) => o.status === 'paid'); const spent = paid.reduce((s, o) => s + o.amount, 0);
    $('#stats').innerHTML = `<div class="stat hi"><span class="k">${user.readOnlyDemo ? 'Sample library' : 'In your library'}</span><span class="v" data-count="${lib.items.length}">${lib.items.length}</span><span class="d">${user.readOnlyDemo ? 'For preview only' : lib.items.length ? 'Ready to download' : 'Nothing yet'}</span></div>
      ${cfg.paidEnabled ? `<div class="stat"><span class="k">Total spent</span><span class="v">${esc(money(spent))}</span><span class="d">${paid.length} paid ${paid.length === 1 ? 'order' : 'orders'}</span></div>` : ''}
      <div class="stat"><span class="k">Free items claimed</span><span class="v">${lib.items.filter((i) => i.source === 'free').length}</span><span class="d">No payment needed</span></div>
      <div class="stat hi2"><span class="k">Saved for later</span><span class="v">${sav.items.length}</span><span class="d">${user.readOnlyDemo ? 'Saving disabled in demo' : sav.items.length ? 'Saved projects' : 'Tap the bookmark on any item'}</span></div>`;
    const days = Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.now() - (29 - i) * 864e5); return { key: d.toISOString().slice(0, 10), label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), full: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), value: 0 }; });
    lib.items.forEach((i) => { const k = String(i.addedAt).slice(0, 10); const d = days.find((x) => x.key === k); if (d) d.value++; });
    const recent = lib.items.slice(0, 3);
    const more = pop.items.filter((a) => !lib.items.some((l) => l.id === a.id)).slice(0, 4);
    $('#ov-rest').innerHTML = `<div class="ov-grid">
      <section class="panel"><h3>${user.readOnlyDemo ? 'Sample item dates, last 30 days' : 'Added to your library, last 30 days'}</h3><div id="chart" class="chart-slot"></div></section>
      ${cfg.paidEnabled ? `<section class="panel"><div class="row spread" style="margin-bottom:18px"><h3>Recent orders</h3><a class="small" href="/dashboard/purchases" style="color:var(--accent)">All orders</a></div>${orders.length ? `<ul class="olist">${orders.slice(0, 4).map((o) => `<li><div class="grow"><b>${esc(o.assetTitle)}</b><span>${esc(ago(o.createdAt))} · ${esc(o.number)}</span></div><div class="r"><b>${esc(money(o.amount))}</b>${statusPill(o.status)}</div></li>`).join('')}</ul>` : `<p class="muted">No orders yet. Free items never create one.</p>`}</section>` : ''}</div>
      <section style="margin-top:56px"><div class="section-head" style="margin-bottom:24px"><h2>${user.readOnlyDemo ? 'Sample library' : recent.length ? 'Recently added to your library' : 'Start your library'}</h2><a class="btn btn-sm" href="${recent.length ? '/dashboard/library' : '/explore?price=free'}">${recent.length ? 'Open library' : 'Browse free items'}</a></div>
      <div class="grid grid-3">${recent.length ? recent.map(libCard).join('') : more.slice(0, 3).map((a) => assetCard(a)).join('')}</div></section>
      ${recent.length && more.length ? `<section style="margin-top:56px"><div class="section-head" style="margin-bottom:24px"><h2>Popular projects</h2><a class="btn btn-sm" href="/explore?sort=popular">See more</a></div><div class="grid grid-4">${more.map((a) => assetCard(a)).join('')}</div></section>` : ''}`;
    barChart($('#chart'), days, { label: 'Items added', fmt: (v) => String(v), height: 300, width: 480, ticksEvery: 6, signal: scope.signal });
    fx(root);
  },

  async library() {
    root.innerHTML = head(user.readOnlyDemo ? 'Sample library' : 'Your library', user.readOnlyDemo ? 'Sample items for exploring the dashboard. Downloads are unavailable in demo.' : 'Everything you own. Download the code any time.', `<div class="searchbar sm"><input class="input" id="q" type="search" placeholder="Search your library" aria-label="Search your library"></div>`) + `<div id="lib" class="grid grid-3" style="margin-top:32px">${skeletonCards(3)}</div>`;
    const { items } = await api.get('/api/me/library'); let q = '';
    const draw = () => {
      const list = items.filter((a) => !q || `${a.title} ${a.category} ${(a.tags || []).join(' ')}`.toLowerCase().includes(q));
      $('#lib').className = list.length ? 'grid grid-3' : '';
      $('#lib').innerHTML = list.length ? list.map(libCard).join('') : items.length ? emptyState({ title: 'Nothing matches that search', body: 'Try a shorter word or clear the box.', mood: 'oh' })
        : emptyState({ title: 'Your library is empty', body: 'Free items are added instantly. Paid items appear here after payment.', action: '<a class="btn btn-primary" href="/explore">Browse the library</a>' });
      fx($('#lib'));
    };
    $('#q').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); }); draw();
  },

  async purchases() {
    // Paid items are switched off. The screen and its code stay for later.
    if (!cfg.paidEnabled) { root.innerHTML = head('Not available', 'Paid items are switched off for now.'); return; }
    root.innerHTML = head('Purchases', 'Receipts for every order you have placed.') + `<div id="tbl" style="margin-top:32px">${skeletonRows(4)}</div>`;
    let orders = []; try { ({ orders } = await api.get('/api/me/orders')); } catch (e) { $('#tbl').innerHTML = errorState({ body: e.message }); return; }
    $('#tbl').innerHTML = orders.length ? `<div class="panel flush"><div class="table-wrap"><table class="table"><thead><tr><th>Item</th><th>Order</th><th>Date</th><th class="num">Amount</th><th>Status</th><th></th></tr></thead><tbody>${orders.map((o) => `<tr><td><b>${esc(o.assetTitle)}</b></td><td class="mono">${esc(o.number)}</td><td>${esc(date(o.createdAt))}</td><td class="num">${esc(money(o.amount))}</td><td>${statusPill(o.status)}</td><td class="actions"><a class="btn btn-sm" href="/dashboard/invoice/${esc(o.number)}">Invoice</a></td></tr>`).join('')}</tbody></table></div></div>`
      : emptyState({ title: 'No purchases yet', body: 'When you buy a project, the receipt will show up here.', action: '<a class="btn btn-primary" href="/explore">Browse the library</a>' });
  },

  async saved() {
    root.innerHTML = head('Saved items', 'Projects you have saved for later.') + `<div id="sv" class="grid grid-3" style="margin-top:32px">${skeletonCards(3)}</div>`;
    const { items } = await api.get('/api/me/saved');
    const draw = (list) => { $('#sv').className = list.length ? 'grid grid-3' : ''; $('#sv').innerHTML = list.length ? list.map((a) => assetCard(a, { saved: true })).join('') : emptyState({ title: 'Nothing saved yet', body: 'Tap the bookmark on any card to keep it here.', action: '<a class="btn btn-primary" href="/explore">Browse the library</a>' }); fx($('#sv')); };
    let list = items; draw(list);
    $('#sv').addEventListener('saved-change', (e) => { if (!e.detail.saved) { list = list.filter((a) => a.slug !== e.detail.slug); setTimeout(() => draw(list), 250); } });
  },

  async billing() {
    // Paid items are switched off. The screen and its code stay for later.
    if (!cfg.paidEnabled) { root.innerHTML = head('Not available', 'Paid items are switched off for now.'); return; }
    root.innerHTML = head('Billing', 'Your payment history and receipts.') + `<div id="bl" style="margin-top:32px">${skeletonRows(3)}</div>`;
    let orders = []; try { ({ orders } = await api.get('/api/me/orders')); } catch (e) { $('#bl').innerHTML = errorState({ body: e.message }); return; }
    const paid = orders.filter((o) => o.status === 'paid'); const last = paid[0];
    const refunded = orders.filter((o) => o.status === 'refunded').reduce((s, o) => s + o.amount, 0);
    $('#bl').innerHTML = `<div class="stats stats-3"><div class="stat hi"><span class="k">Total paid</span><span class="v">${esc(money(paid.reduce((s, o) => s + o.amount, 0)))}</span><span class="d">${paid.length} ${paid.length === 1 ? 'order' : 'orders'}</span></div>
      <div class="stat"><span class="k">Last payment</span><span class="v">${last ? esc(money(last.amount)) : '–'}</span><span class="d">${last ? esc(date(last.paidAt)) : 'No payments yet'}</span></div>
      <div class="stat"><span class="k">Refunded</span><span class="v">${esc(money(refunded))}</span><span class="d">Back on your card</span></div></div>
      <div class="ov-grid" style="margin-top:28px"><section class="panel"><h3>Payment method</h3>${last ? `<div class="paycard"><div class="chip-ic">${icon('card')}</div><div><b>${esc(last.cardBrand || 'Card')} ending ${esc(last.cardLast4 || '••••')}</b><span class="small muted" style="display:block">Last used ${esc(date(last.paidAt))}</span></div></div>` : '<p class="muted">No card used yet.</p>'}<p class="small muted" style="margin-top:18px">We do not store card numbers. You enter your card each time, and the payment provider handles it.${cfg.paymentTest ? ' This site is in test mode, so no real money is charged.' : ''}</p></section>
      <section class="panel"><div class="row spread" style="margin-bottom:18px"><h3>Receipts</h3><a class="small" href="/dashboard/purchases" style="color:var(--accent)">All orders</a></div>${paid.length ? `<ul class="olist">${paid.slice(0, 5).map((o) => `<li><div class="grow"><b>${esc(o.assetTitle)}</b><span>${esc(date(o.paidAt))}</span></div><div class="r"><b>${esc(money(o.amount))}</b><a class="small" href="/dashboard/invoice/${esc(o.number)}" style="color:var(--accent)">Invoice</a></div></li>`).join('')}</ul>` : '<p class="muted">Paid orders will be listed here.</p>'}</section></div>`;
  },

  async settings() {
    if (user.readOnlyDemo) {
      root.innerHTML = head('Settings', 'This is a shared, read-only demo account.') + `<section class="panel"><h3>Demo account</h3><p class="muted" style="margin-top:10px">Profile edits, password changes and account deletion are disabled. Use the Admin sign in button above to leave demo and log in with your own credentials.</p></section>`;
      return;
    }
    root.innerHTML = head('Settings', 'Your profile and sign in details.') + `<div class="set-grid">
      <section class="panel"><h3>Profile</h3><form id="pf" class="stack" novalidate><div class="field"><label for="nm">Full name</label><input class="input" id="nm" value="${esc(user.name)}" maxlength="60" autocomplete="name"></div>
        <div class="field"><label for="em">Email</label><input class="input" id="em" value="${esc(user.email)}" disabled><div class="hint">${user.emailVerified ? 'Verified' : 'Not verified yet'}. To change your email, contact support.</div></div><button class="btn btn-primary" type="submit">Save profile</button></form></section>
      <section class="panel"><h3>Password</h3><form id="pw" class="stack" novalidate><div class="field"><label for="cur">Current password</label><input class="input" id="cur" type="password" autocomplete="current-password"></div>
        <div class="field"><label for="nw">New password</label><input class="input" id="nw" type="password" autocomplete="new-password" placeholder="At least 8 characters"></div><button class="btn btn-primary" type="submit">Change password</button><p class="hint">Changing it logs you out of other devices.</p></form></section>
      <section class="panel danger"><h3>Delete account</h3><p>This removes your account, your library and your saved items for good. Receipts needed for accounting are kept without your personal details.</p><button class="btn btn-danger" id="del" style="margin-top:18px">Delete my account</button></section></div>`;
    $('#pf').addEventListener('submit', async (e) => { e.preventDefault(); const n = $('#nm'); if (n.value.trim().length < 2) return fieldError(n, 'Please type your name.'); fieldError(n, ''); const b = e.target.querySelector('button'); setBusy(b, true, 'Saving'); try { const r = await api.patch('/api/me', { name: n.value.trim() }); user = r.user; toast('Profile saved'); const sn = $('#side-name'); if (sn) sn.textContent = user.name; } catch (err) { showError(e.target, err.message); } finally { setBusy(b, false); } });
    $('#pw').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; showError(f, ''); const cur = $('#cur'), nw = $('#nw'); let bad = false;
      if (!cur.value) { fieldError(cur, 'Type your current password.'); bad = true; } else fieldError(cur, ''); if (nw.value.length < 8) { fieldError(nw, 'Use at least 8 characters.'); bad = true; } else fieldError(nw, ''); if (bad) return;
      const b = f.querySelector('button'); setBusy(b, true, 'Saving'); try { await api.post('/api/me/password', { current: cur.value, next: nw.value }); cur.value = nw.value = ''; toast('Password changed'); } catch (err) { showError(f, err.message); } finally { setBusy(b, false); } });
    $('#del').addEventListener('click', async () => {
      const d = document.createElement('dialog'); d.className = 'modal';
      d.innerHTML = `<form method="dialog" class="in"><h3>Delete your account?</h3><p>This cannot be undone. Type your password to confirm.</p><div class="field" style="margin-top:14px"><input class="input" id="dp" type="password" autocomplete="current-password" aria-label="Your password"><div class="err" id="de"></div></div><div class="acts"><button class="btn btn-ghost" value="no">Cancel</button><button class="btn btn-danger" value="yes" id="dok">Delete forever</button></div></form>`;
      document.body.appendChild(d); d.showModal(); d.addEventListener('close', () => retireDialog(d));
      $('#dok').addEventListener('click', async (e) => { e.preventDefault(); try { await api.del('/api/me', { password: $('#dp').value, confirm: $('#dp').value }); scope.go('/'); } catch (err) { $('#de').textContent = err.message; } });
    });
  },

  async invoice() {
    // Paid items are switched off. The screen and its code stay for later.
    if (!cfg.paidEnabled) { root.innerHTML = head('Not available', 'Paid items are switched off for now.'); return; }
    const number = decodeURIComponent(location.pathname.split('/')[3] || '');
    root.innerHTML = '<div class="skel" style="height:420px;border-radius:24px"></div>';
    let r; try { r = await api.get(`/api/me/orders/${encodeURIComponent(number)}`); } catch (e) { root.innerHTML = e.status === 404 ? emptyState({ title: 'Invoice not found', body: 'That order is not on your account.', mood: 'sad', action: '<a class="btn btn-primary" href="/dashboard/purchases">Back to purchases</a>' }) : errorState({ body: e.message }); return; }
    const o = r.order;
    root.innerHTML = `<div class="no-print">${head('Invoice', `<a href="/dashboard/purchases" style="color:var(--accent)">Back to purchases</a>`, `<button class="btn btn-primary" id="print">${icon('download')}Print or save as PDF</button>`)}</div>
      <article class="invoice card"><div class="inv-top"><div><b class="inv-brand">${esc(r.seller.name)}</b><p class="small muted">Source code marketplace</p></div><div class="r"><h2>Invoice</h2><span class="mono">${esc(o.number)}</span></div></div>
      <div class="inv-meta"><div><span class="k">Billed to</span><b>${esc(r.buyer.name)}</b><span>${esc(r.buyer.email)}</span></div><div><span class="k">Date</span><b>${esc(dateTime(o.paidAt || o.createdAt))}</b></div><div><span class="k">Status</span>${statusPill(o.status)}</div>${o.cardLast4 ? `<div><span class="k">Paid with</span><b>${esc(o.cardBrand || 'Card')} ending ${esc(o.cardLast4)}</b></div>` : ''}</div>
      <table class="table"><thead><tr><th>Description</th><th class="num">Amount</th></tr></thead><tbody><tr><td><b>${esc(o.assetTitle)}</b><br><span class="small muted">Source code licence, instant download</span></td><td class="num">${esc(money(o.amount))}</td></tr></tbody></table>
      <div class="inv-total"><span>Total</span><b>${esc(money(o.amount))}</b></div>${o.status === 'refunded' ? `<p class="small muted">Refunded on ${esc(date(o.refundedAt))}.</p>` : ''}</article>`;
    $('#print').addEventListener('click', () => window.print());
  },
};

(async () => {
  user = await boot({ requireUser: true }); if (!user) return;
  if (!user.emailVerified && view !== 'settings') root.insertAdjacentHTML('beforebegin', `<div class="banner warn" style="margin-bottom:24px"><span><b>Confirm your email</b> to buy or download.</span><a class="btn btn-sm" href="/verify-email?email=${encodeURIComponent(user.email)}">Confirm</a></div>`);
  try { await views[view](); } catch (e) { if (!scope.signal.aborted) fail(e, () => scope.go(location.href, { replace: true })); }
})();

}
