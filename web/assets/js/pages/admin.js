import { boot as pageBoot, fx as pageFx } from '../lib/boot.js?v=20261104-support1';
import { api as pageApi, qs } from '../lib/api.js?v=20261104-support1';
import { $ as page$, $$ as page$$, esc, on as pageOn, money, date, dateTime, ago, num, compact, catLabel, cfg, setBusy, debounce, params } from '../lib/dom.js?v=20261104-support1';
import { icon } from '../lib/icons.js?v=20261104-support1';
import { barChart } from '../lib/charts.js?v=20261104-support1';
import { toast as pageToast, confirmDialog as pageConfirmDialog, emptyState, errorState, statusPill, skeletonRows, stars } from '../lib/ui.js?v=20261104-support1';
import { showError, fieldError } from '../lib/auth-ui.js?v=20261104-support1';
import { previewHTML } from '../lib/preview.js?v=20261104-support1';
import { retireDialog } from '../lib/motion.js?v=20261104-support1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const $$ = (selector, root = scope.root) => page$$(selector, root);
  const on = (root, event, selector, fn) => pageOn(root === document ? scope.root : root, event, selector, fn);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const fx = (root = scope.root) => { if (!scope.signal.aborted) pageFx(root); };
  const api = pageApi.withScope(scope);
  const toast = (...args) => { if (!scope.signal.aborted) pageToast(...args); };
  const confirmDialog = (options) => pageConfirmDialog({ ...options, signal: scope.signal });

// Admin dashboard: one module, one view per page (data-view on #view).

const root = $('#view'); const view = root.dataset.view; let me = null;
const head = (title, sub, actions = '') => `<div class="dash-head"><div><h1 class="h-page" style="margin:0">${esc(title)}</h1>${sub ? `<p class="muted" style="margin-top:8px">${sub}</p>` : ''}</div>${actions}</div>`;
const pager = (p, pages, total) => pages > 1 ? `<div class="pager row spread"><span class="small muted">${num(total)} total · page ${p} of ${pages}</span><div class="row"><button class="btn btn-sm" data-page="${p - 1}" ${p <= 1 ? 'disabled' : ''}>Previous</button><button class="btn btn-sm" data-page="${p + 1}" ${p >= pages ? 'disabled' : ''}>Next</button></div></div>` : '';
const table = (cols, rows) => `<div class="panel flush"><div class="table-wrap"><table class="table"><thead><tr>${cols.map((c) => `<th${c.cls ? ` class="${c.cls}"` : ''}>${esc(c.h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
const mc = (v) => (v >= 1e6 * (10 ** (cfg.minorUnits || 0)) ? `${cfg.currency} ${(v / (10 ** (cfg.minorUnits || 0)) / 1e6).toFixed(2).replace(/\.?0+$/, '')}M` : money(v));
const err = (e) => toast(e.message || 'Something went wrong', 'bad');

const views = {
  async overview() {
    root.innerHTML = head('Overview', 'Sales, downloads and recent activity.', '<a class="btn btn-primary" href="/admin/assets/new">Add an asset</a>') + `<div class="stats" id="k">${'<div class="stat"><div class="skel" style="height:70px"></div></div>'.repeat(4)}</div><div id="rest"></div>`;
    const o = await api.get('/api/admin/overview'); const k = o.kpis;
    const m = (v) => money(v);
    $('#k').innerHTML = `<div class="stat hi"><span class="k">Revenue</span><span class="v" title="${esc(m(k.revenue))}">${esc(mc(k.revenue))}</span><span class="d">${num(k.paidOrders)} paid orders</span></div>
      <div class="stat"><span class="k">Members</span><span class="v">${num(k.users)}</span><span class="d">${num(k.verifiedUsers)} verified</span></div>
      <div class="stat"><span class="k">Downloads</span><span class="v">${num(k.downloads)}</span><span class="d">${num(k.freeDownloads)} of free items</span></div>
      <div class="stat hi2"><span class="k">Free items claimed</span><span class="v">${num(k.freeGets)}</span><span class="d">${num(k.published)} published, ${num(k.drafts)} drafts</span></div>`;
    const days = o.revenueByDay.map((d) => ({ label: new Date(d.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), full: new Date(d.day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), value: d.total }));
    $('#rest').innerHTML = `${k.needsAttention ? `<div class="banner warn" style="margin-top:24px"><span><b>${k.needsAttention}</b> ${k.needsAttention === 1 ? 'order is' : 'orders are'} pending or failed.</span><a class="btn btn-sm" href="/admin/orders?status=pending">Review</a></div>` : ''}
      <div class="ov-grid"><section class="panel"><h3>Revenue, last 30 days</h3><div id="rev" class="chart-slot"></div></section>
      <section class="panel"><h3>Best sellers</h3>${o.bestSellers.length ? `<ol class="olist rank">${o.bestSellers.map((b, i) => `<li><span class="rk">${i + 1}</span><div class="grow"><a href="/asset/${esc(b.slug)}"><b>${esc(b.title)}</b></a><span>${num(b.sales)} ${b.sales === 1 ? 'sale' : 'sales'}</span></div><div class="r"><b>${esc(m(b.revenue))}</b></div></li>`).join('')}</ol>` : '<p class="muted">No sales yet.</p>'}</section></div>
      <div class="ov-grid even"><section class="panel flush"><div class="row spread" style="padding:20px 20px 4px"><h3>Recent orders</h3><a class="small" href="/admin/orders" style="color:var(--accent)">All orders</a></div><div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th>Item</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>${o.recentOrders.map((x) => `<tr><td><b>${esc(x.customer)}</b><small class="sub2">${esc(ago(x.createdAt))}</small></td><td>${esc(x.asset)}</td><td class="num">${esc(m(x.amount))}</td><td>${statusPill(x.status)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No orders yet.</td></tr>'}</tbody></table></div></section>
      <section class="panel"><div class="row spread" style="margin-bottom:12px"><h3>Newest members</h3><a class="small" href="/admin/users" style="color:var(--accent)">All users</a></div><ul class="olist">${o.newestUsers.map((u) => `<li><span class="avatar sm">${esc(u.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</span><div class="grow"><b>${esc(u.name)}</b><span>${esc(u.email)}</span></div><div class="r"><span>${esc(ago(u.createdAt))}</span></div></li>`).join('')}</ul></section></div>`;
    barChart($('#rev'), days, { label: 'Revenue', fmt: (v) => m(v), height: 300, width: 480, ticksEvery: 6, signal: scope.signal });
  },

  async assets() {
    const st = { q: '', status: params().status || '', category: '', page: 1 }; let seq = 0;
    root.innerHTML = head('Assets', 'All catalogue items, including drafts.', '<a class="btn btn-primary" href="/admin/assets/new">Add an asset</a>') +
      `<div class="toolbar"><div class="searchbar sm">${icon('search')}<input id="q" type="search" placeholder="Search by title" aria-label="Search assets"></div>
      <select class="select" id="status" aria-label="Status"><option value="">All statuses</option><option value="published">Published</option><option value="draft">Draft</option></select>
      <select class="select" id="cat" aria-label="Category"><option value="">All categories</option>${cfg.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('')}</select></div><div id="list">${skeletonRows(5)}</div>`;
    $('#status').value = st.status;
    const load = async () => {
      const my = ++seq;
      try {
        const r = await api.get(`/api/admin/assets${qs({ q: st.q, status: st.status, category: st.category, page: st.page, limit: 12 })}`); if (my !== seq) return;
        $('#list').innerHTML = r.items.length ? table([{ h: 'Item' }, { h: 'Category' }, { h: 'Price', cls: 'num' }, { h: 'Status' }, { h: 'Views', cls: 'num' }, { h: 'Downloads', cls: 'num' }, { h: '' }],
          r.items.map((a) => `<tr><td><div class="cell-asset"><div class="thumb acc-${esc(a.accent)}">${a.coverUrl ? `<img src="${esc(a.coverUrl)}" alt="" loading="lazy">` : `<i></i>`}</div><div><b>${esc(a.title)}</b><small class="sub2">/${esc(a.slug)}${a.isDemo ? ' · demo' : ''}</small></div></div></td><td>${esc(catLabel(a.category))}</td><td class="num">${a.isFree ? 'Free' : esc(money(a.price))}</td><td>${statusPill(a.status)}</td><td class="num">${num(a.views)}</td><td class="num">${num(a.downloads)}</td>
            <td class="actions"><a class="btn btn-sm" href="/admin/assets/${esc(a.id)}/edit">Edit</a> <button class="btn btn-sm btn-ghost" data-del="${esc(a.id)}" data-t="${esc(a.title)}" aria-label="Delete ${esc(a.title)}">${icon('trash')}</button></td></tr>`).join('')) + pager(r.page, r.pages, r.total)
          : emptyState({ title: 'No assets match', body: st.q || st.status || st.category ? 'Try clearing the filters.' : 'Add your first asset to start selling.', action: '<a class="btn btn-primary" href="/admin/assets/new">Add an asset</a>' });
      } catch (e) { $('#list').innerHTML = errorState({ body: e.message }); $('#list [data-retry]')?.addEventListener('click', load); }
    };
    $('#q').addEventListener('input', debounce((e) => { st.q = e.target.value.trim(); st.page = 1; load(); }, 250));
    $('#status').addEventListener('change', (e) => { st.status = e.target.value; st.page = 1; load(); });
    $('#cat').addEventListener('change', (e) => { st.category = e.target.value; st.page = 1; load(); });
    on(root, 'click', '[data-page]', (e, b) => { st.page = +b.dataset.page; load(); });
    on(root, 'click', '[data-del]', async (e, b) => { if (!(await confirmDialog({ title: `Delete "${b.dataset.t}"?`, body: 'This removes the item, its files and its reviews. Past orders keep their receipts.', ok: 'Delete item', danger: true }))) return; try { await api.del(`/api/admin/assets/${b.dataset.del}`); toast('Item deleted'); load(); } catch (x) { err(x); } });
    load();
  },

  async 'asset-form'() {
    const id = location.pathname.match(/\/assets\/([^/]+)\/edit/)?.[1]; let D = null;
    if (id) { try { D = await api.get(`/api/admin/assets/${id}`); } catch (e) { root.innerHTML = e.status === 404 ? emptyState({ title: 'Item not found', body: 'It may have been deleted.', mood: 'sad', action: '<a class="btn btn-primary" href="/admin/assets">Back to assets</a>' }) : errorState({ body: e.message }); return; } }
    const a = D ? D.asset : { title: '', slug: '', category: '', summary: '', description: '', tags: [], techStack: [], license: 'standard', accent: 'violet', isFree: false, price: '', featured: false, status: 'draft' };
    scope.title(`${D ? 'Edit' : 'Add'} asset · ${cfg.storeName}`);
    const acc = { violet: '#c4602c', blue: '#149668', teal: '#18b07a', lime: '#d7f50a', amber: '#ecac3e' };
    root.innerHTML = head(D ? `Edit ${a.title}` : 'Add an asset', `<a href="/admin/assets" style="color:var(--accent)">Back to assets</a>`, D ? `<a class="btn" href="/asset/${esc(a.slug)}" target="_blank" rel="noopener">View public page</a>` : '') + `
    <form id="f" class="af" data-unsaved-guard novalidate>
      <div class="af-main">
        <section class="panel stack"><h3>Details</h3>
          <div class="field"><label for="title">Title</label><input class="input" id="title" name="title" maxlength="80" value="${esc(a.title)}" required></div>
          <div class="two"><div class="field"><label for="slug">Web address</label><input class="input" id="slug" name="slug" value="${esc(a.slug)}" placeholder="auto from title"><div class="hint">/asset/<span id="slug-p">${esc(a.slug || 'your-title')}</span></div></div>
          <div class="field"><label for="category">Category</label><select class="select" id="category" name="category" required><option value="">Choose</option>${cfg.categories.map((c) => `<option value="${esc(c.id)}" ${a.category === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></div></div>
          <div class="field"><label for="summary">Short summary</label><input class="input" id="summary" name="summary" maxlength="160" value="${esc(a.summary)}"><div class="hint"><span id="sc">${(a.summary || '').length}</span> of 160. Shown on the card.</div></div>
          <div class="field"><label for="description">Description</label><textarea class="textarea" id="description" name="description" rows="7" maxlength="5000">${esc(a.description)}</textarea></div>
          <div class="two"><div class="field"><label for="tags">Tags</label><input class="input" id="tags" name="tags" value="${esc((a.tags || []).join(', '))}" placeholder="react, tailwind, dark"></div>
          <div class="field"><label for="techStack">Tech stack</label><input class="input" id="techStack" name="techStack" value="${esc((a.techStack || []).join(', '))}" placeholder="HTML, CSS, JS"></div></div>
        </section>
        <section class="panel stack"><h3>Files</h3>
          <div class="field"><label for="code">Code (ZIP)</label><input class="input file" id="code" name="code" type="file" accept=".zip"><div class="hint">${D && D.code ? `Current: <b>${esc(D.code.filename)}</b> · ${esc((D.code.size / 1024).toFixed(0))} KB. Choose a file only to replace it.` : 'The private source buyers download. Never shown publicly.'}</div></div>
          <div class="field"><label for="preview">Live preview (HTML or ZIP)</label><input class="input file" id="preview" name="preview" type="file" accept=".html,.htm,.zip"><div class="hint">Runs in a sandbox on the item page and cards. A single HTML file or a ZIP with index.html.</div></div>
          <div class="field"><label for="cover">Cover image (optional)</label><input class="input file" id="cover" name="cover" type="file" accept="image/png,image/jpeg,image/webp"><div class="hint">Used when there is no live preview.</div></div>
        </section>
      </div>
      <aside class="af-side">
        <section class="panel stack"><h3>Publish</h3>
          <div class="field"><label for="status">Status</label><select class="select" id="status" name="status"><option value="draft" ${a.status !== 'published' ? 'selected' : ''}>Draft (hidden)</option><option value="published" ${a.status === 'published' ? 'selected' : ''}>Published</option></select></div>
          <label class="check"><input type="checkbox" class="switch" id="featured" ${a.featured ? 'checked' : ''}><span>Feature on the home page</span></label>
          <button class="btn btn-primary btn-lg btn-block" type="submit">${D ? 'Save changes' : 'Create asset'}</button>
        </section>
        <section class="panel stack"><h3>Price</h3>
          <label class="check"><input type="checkbox" class="switch" id="isFree" ${a.isFree ? 'checked' : ''}><span>This item is free</span></label>
          <div class="field" id="price-f"><label for="price">Price (${esc(cfg.currency)})</label><input class="input" id="price" name="price" inputmode="numeric" value="${a.isFree || !a.price ? '' : esc(String(a.price / (10 ** (cfg.minorUnits || 0))))}" placeholder="e.g. 25000"></div>
          <div class="field"><label for="license">Licence</label><select class="select" id="license" name="license">${cfg.licenses.map((l) => `<option value="${esc(l.id)}" ${a.license === l.id ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select></div>
        </section>
        <section class="panel stack"><h3>Card colour</h3><div class="swatches" role="radiogroup" aria-label="Card colour">${Object.entries(acc).map(([k, c]) => `<label class="sw"><input type="radio" name="accent" value="${k}" ${a.accent === k ? 'checked' : ''}><span style="background:${c}" title="${k}"></span><em class="sr">${k}</em></label>`).join('')}</div></section>
        ${D ? `<section class="panel"><h3>Stats</h3><dl class="kv"><div><dt>Sales</dt><dd>${num(D.stats.sales)}</dd></div><div><dt>Revenue</dt><dd>${esc(money(D.stats.revenue))}</dd></div><div><dt>Members</dt><dd>${num(D.stats.owners)}</dd></div><div><dt>Views</dt><dd>${num(D.stats.views)}</dd></div><div><dt>Downloads</dt><dd>${num(D.stats.downloads)}</dd></div></dl></section>` : ''}
      </aside>
    </form>`;
    const f = $('#f'); const free = $('#isFree');
    const sync = () => { $('#price-f').hidden = free.checked; }; free.addEventListener('change', sync); sync();
    $('#summary').addEventListener('input', (e) => { $('#sc').textContent = e.target.value.length; });
    let slugTouched = !!a.slug; $('#slug').addEventListener('input', () => { slugTouched = true; $('#slug-p').textContent = $('#slug').value || 'your-title'; });
    $('#title').addEventListener('input', (e) => { if (!slugTouched) { const s = e.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); $('#slug').value = s; $('#slug-p').textContent = s || 'your-title'; } });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); showError(f, ''); let bad = false;
      const t = $('#title'), c = $('#category'), p = $('#price');
      if (t.value.trim().length < 3) { fieldError(t, 'The title needs at least 3 characters.'); bad = true; } else fieldError(t, '');
      if (!c.value) { fieldError(c, 'Pick a category.'); bad = true; } else fieldError(c, '');
      if (!free.checked && !(Number(p.value) > 0)) { fieldError(p, 'Enter a price above 0.'); bad = true; } else fieldError(p, '');
      if (bad) { f.querySelector('[aria-invalid]')?.focus(); return; }
      const fd = new FormData();
      ['title', 'slug', 'category', 'summary', 'description', 'tags', 'techStack', 'license', 'status'].forEach((k) => fd.append(k, $(`#${k}`).value));
      fd.append('accent', f.querySelector('[name=accent]:checked')?.value || 'violet'); fd.append('featured', $('#featured').checked ? 'true' : 'false'); fd.append('isFree', free.checked ? 'true' : 'false');
      if (!free.checked) fd.append('price', String(Math.round(Number(p.value) * (10 ** (cfg.minorUnits || 0)))));
      ['code', 'preview', 'cover'].forEach((k) => { const file = $(`#${k}`).files[0]; if (file) fd.append(k, file, file.name); });
      const btn = f.querySelector('[type=submit]'); setBusy(btn, true, 'Saving');
      try { const r = await api.form(D ? 'PATCH' : 'POST', D ? `/api/admin/assets/${id}` : '/api/admin/assets', fd); delete f.dataset.unsaved; toast(D ? 'Changes saved' : 'Asset created'); if (!D) scope.go(`/admin/assets/${r.asset.id}/edit`); else { setBusy(btn, false); scope.go(location.href, { replace: true }); } }
      catch (x) { setBusy(btn, false); showError(f, x.message); }
    });
  },

  async orders() {
    const st = { q: '', status: params().status || '', page: 1 }; let seq = 0;
    root.innerHTML = head('Orders', 'Every payment attempt, newest first.') + `<div class="stats" id="ot"></div><div class="toolbar" style="margin-top:28px"><div class="tabs" id="tabs" role="tablist">${[['', 'All'], ['paid', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed'], ['refunded', 'Refunded']].map(([v, l]) => `<button role="tab" data-s="${v}" aria-selected="${st.status === v}">${l}</button>`).join('')}</div><div class="searchbar sm">${icon('search')}<input id="q" type="search" placeholder="Order, customer or item" aria-label="Search orders"></div></div><div id="list">${skeletonRows(5)}</div>`;
    const load = async () => {
      const my = ++seq;
      try {
        const r = await api.get(`/api/admin/orders${qs({ q: st.q, status: st.status, page: st.page, limit: 15 })}`); if (my !== seq) return; const t = r.totals;
        $('#ot').innerHTML = `<div class="stat hi"><span class="k">Revenue</span><span class="v" title="${esc(money(t.revenue))}">${esc(mc(t.revenue))}</span><span class="d">${num(t.paid)} paid</span></div><div class="stat"><span class="k">Refunded</span><span class="v">${esc(money(t.refunded))}</span><span class="d">${num(t.refundedCount)} orders</span></div><div class="stat"><span class="k">Need attention</span><span class="v">${num(t.attention)}</span><span class="d">Pending or failed</span></div><div class="stat hi2"><span class="k">Showing</span><span class="v">${num(r.total)}</span><span class="d">${st.status || 'all'} orders</span></div>`;
        $('#list').innerHTML = r.orders.length ? table([{ h: 'Order' }, { h: 'Customer' }, { h: 'Item' }, { h: 'Amount', cls: 'num' }, { h: 'Status' }, { h: 'Date' }, { h: '' }],
          r.orders.map((o) => `<tr><td class="mono">${esc(o.number)}</td><td><b>${esc(o.customer)}</b><small class="sub2">${esc(o.email)}</small></td><td>${esc(o.assetTitle)}</td><td class="num">${esc(money(o.amount))}</td><td>${statusPill(o.status)}${o.failureReason ? `<small class="sub2">${esc(o.failureReason)}</small>` : ''}</td><td class="nw">${esc(date(o.createdAt))}</td>
          <td class="actions">${o.status === 'paid' ? `<button class="btn btn-sm" data-refund="${esc(o.number)}">Refund</button>` : o.status !== 'refunded' ? `<button class="btn btn-sm" data-paid="${esc(o.number)}">Mark paid</button>` : ''}</td></tr>`).join('')) + pager(r.page, r.pages, r.total)
          : emptyState({ title: 'No orders here', body: st.q || st.status ? 'Try another filter or search.' : 'Orders appear when someone buys an item.' });
      } catch (e) { $('#list').innerHTML = errorState({ body: e.message }); $('#list [data-retry]')?.addEventListener('click', load); }
    };
    $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; st.status = b.dataset.s; st.page = 1; $$('#tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b))); load(); });
    $('#q').addEventListener('input', debounce((e) => { st.q = e.target.value.trim(); st.page = 1; load(); }, 250));
    on(root, 'click', '[data-page]', (e, b) => { st.page = +b.dataset.page; load(); });
    on(root, 'click', '[data-refund]', async (e, b) => { if (!(await confirmDialog({ title: `Refund ${b.dataset.refund}?`, body: 'The buyer loses access to this item and the order is marked refunded.', ok: 'Refund order', danger: true }))) return; try { await api.post(`/api/admin/orders/${b.dataset.refund}/refund`); toast('Order refunded'); load(); } catch (x) { err(x); } });
    on(root, 'click', '[data-paid]', async (e, b) => { if (!(await confirmDialog({ title: `Mark ${b.dataset.paid} as paid?`, body: 'Use this when you confirmed the payment outside the site. The buyer gets access right away.', ok: 'Mark as paid' }))) return; try { await api.post(`/api/admin/orders/${b.dataset.paid}/mark-paid`); toast('Order marked as paid'); load(); } catch (x) { err(x); } });
    load();
  },

  async users() {
    const st = { q: '', status: '', page: 1 }; let seq = 0;
    root.innerHTML = head('Users', 'Members and admins.') + `<div class="toolbar"><div class="searchbar sm">${icon('search')}<input id="q" type="search" placeholder="Name or email" aria-label="Search users"></div><select class="select" id="status" aria-label="Status"><option value="">All users</option><option value="active">Active</option><option value="suspended">Suspended</option></select></div><div id="list">${skeletonRows(5)}</div>`;
    const load = async () => {
      const my = ++seq;
      try {
        const r = await api.get(`/api/admin/users${qs({ q: st.q, status: st.status, page: st.page, limit: 15 })}`); if (my !== seq) return;
        $('#list').innerHTML = r.users.length ? table([{ h: 'User' }, { h: 'Role and status' }, { h: 'Spent', cls: 'num' }, { h: 'Last seen' }, { h: '' }],
          r.users.map((u) => `<tr><td><div class="cell-user"><span class="avatar">${esc(u.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</span><div><b>${esc(u.name)}</b><small>${esc(u.email)}${u.isDemo ? ' · demo account' : ''}${u.emailVerified ? '' : ' · not verified'}</small></div></div></td><td class="nw">${statusPill(u.role)} ${statusPill(u.status)}</td><td class="num">${esc(money(u.spent))}<small class="sub2">${num(u.owned)} ${u.owned === 1 ? 'item' : 'items'}</small></td><td class="nw">${u.lastLoginAt ? esc(ago(u.lastLoginAt)) : 'Never'}</td>
          <td class="actions"><button class="btn btn-sm" data-access="${esc(u.id)}" data-n="${esc(u.name)}">Manage</button></td></tr>`).join('')) + pager(r.page, r.pages, r.total)
           : emptyState({ title: 'No users match', body: 'Try a different search.', mood: 'oh' });
      } catch (e) { $('#list').innerHTML = errorState({ body: e.message }); $('#list [data-retry]')?.addEventListener('click', load); }
    };
    $('#q').addEventListener('input', debounce((e) => { st.q = e.target.value.trim(); st.page = 1; load(); }, 250));
    $('#status').addEventListener('change', (e) => { st.status = e.target.value; st.page = 1; load(); });
    on(root, 'click', '[data-page]', (e, b) => { st.page = +b.dataset.page; load(); });
    on(root, 'click', '[data-access]', async (e, b) => {
      const uid = b.dataset.access; const d = document.createElement('dialog'); d.className = 'modal wide'; document.body.appendChild(d); d.addEventListener('close', () => { retireDialog(d); load(); });
      const draw = async () => {
        const [u, all] = await Promise.all([api.get(`/api/admin/users/${uid}`), api.get('/api/admin/assets?status=published&limit=100')]);
        if (u.user.readOnlyDemo) {
          d.innerHTML = `<div class="in"><div class="row spread"><h3>${esc(b.dataset.n)} · demo</h3><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div><p class="muted" style="margin-top:16px">Demo identities are read-only and cannot receive admin rights or real item access. Public demo access can be disabled in the deployment configuration.</p></div>`;
          d.querySelector('[data-close]').onclick = () => d.close();
          return;
        }
        const have = new Set(u.access.map((x) => x.assetId));
        d.innerHTML = `<div class="in"><div class="row spread"><h3>${esc(b.dataset.n)}</h3><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
          ${u.user.id === me.id ? '' : `<div class="row acct"><button class="btn btn-sm" id="rl">${u.user.role === 'admin' ? 'Remove admin rights' : 'Make admin'}</button><button class="btn btn-sm ${u.user.status === 'active' ? 'btn-danger' : ''}" id="st">${u.user.status === 'active' ? 'Suspend account' : 'Reactivate account'}</button></div>`}<h4 style="margin-top:8px">Items they can open</h4>${u.access.length ? `<ul class="olist">${u.access.map((x) => `<li><div class="grow"><b>${esc(x.title)}</b><span>${esc(x.source)} · since ${esc(date(x.since))}</span></div><button class="btn btn-sm" data-revoke="${esc(x.assetId)}">Revoke</button></li>`).join('')}</ul>` : '<p class="muted">No items yet.</p>'}
          <div class="field"><label for="ga">Give access to</label><div class="row"><select class="select" id="ga"><option value="">Choose an item</option>${all.items.filter((a) => !have.has(a.id)).map((a) => `<option value="${esc(a.id)}">${esc(a.title)}</option>`).join('')}</select><button class="btn btn-primary" id="gb">Grant</button></div></div></div>`;
        d.querySelector('[data-close]').onclick = () => d.close();
        const rl = d.querySelector('#rl'), stb = d.querySelector('#st');
        if (rl) rl.onclick = async () => { const to = u.user.role === 'admin' ? 'member' : 'admin'; if (!(await confirmDialog({ title: to === 'admin' ? 'Make this user an admin?' : 'Remove admin rights?', body: to === 'admin' ? 'Admins can manage assets, orders, users and settings.' : 'They become a regular member.', ok: 'Confirm', danger: to !== 'admin' }))) return; try { await api.patch(`/api/admin/users/${uid}`, { role: to }); toast('Role updated'); draw(); } catch (z) { err(z); } };
        if (stb) stb.onclick = async () => { const to = u.user.status === 'active' ? 'suspended' : 'active'; if (to === 'suspended' && !(await confirmDialog({ title: 'Suspend this user?', body: 'They are logged out now and cannot log in until you reactivate them.', ok: 'Suspend', danger: true }))) return; try { await api.patch(`/api/admin/users/${uid}`, { status: to }); toast(to === 'suspended' ? 'User suspended' : 'User reactivated'); draw(); } catch (z) { err(z); } };
        d.querySelectorAll('[data-revoke]').forEach((x) => x.addEventListener('click', async () => { try { await api.post(`/api/admin/users/${uid}/revoke`, { assetId: x.dataset.revoke }); toast('Access revoked'); draw(); } catch (z) { err(z); } }));
        d.querySelector('#gb').onclick = async () => { const v = d.querySelector('#ga').value; if (!v) return; try { await api.post(`/api/admin/users/${uid}/grant`, { assetId: v }); toast('Access granted'); draw(); } catch (z) { err(z); } };
      };
      await draw(); d.showModal();
    });
    load();
  },

  async reviews() {
    const st = { status: '', page: 1 }; let seq = 0;
    root.innerHTML = head('Reviews', 'Review customer feedback and manage published reviews.') + `<div class="toolbar"><div class="tabs" id="tabs">${[['', 'All'], ['published', 'Published'], ['pending', 'Pending'], ['hidden', 'Hidden']].map(([v, l]) => `<button data-s="${v}" aria-selected="${st.status === v}">${l}</button>`).join('')}</div></div><div id="list">${skeletonRows(4)}</div>`;
    const load = async () => {
      const my = ++seq;
      try {
        const r = await api.get(`/api/admin/reviews${qs({ status: st.status, page: st.page, limit: 10 })}`); if (my !== seq) return;
        $('#list').innerHTML = r.reviews.length ? `<div class="rv-list">${r.reviews.map((v) => `<article class="panel rv"><div class="row spread"><div><b>${esc(v.author)}</b> <span class="muted">on</span> <a href="/asset/${esc(v.assetSlug)}" style="color:var(--accent)">${esc(v.assetTitle)}</a></div>${statusPill(v.status)}</div><div class="row" style="margin:8px 0">${stars(v.rating)}<span class="small muted">${esc(ago(v.createdAt))}</span></div><p>${esc(v.body || 'No comment.')}</p><div class="row" style="margin-top:16px">${v.status !== 'published' ? `<button class="btn btn-sm btn-primary" data-set="${esc(v.id)}" data-to="published">Publish</button>` : `<button class="btn btn-sm" data-set="${esc(v.id)}" data-to="hidden">Hide</button>`}<button class="btn btn-sm btn-ghost" data-rdel="${esc(v.id)}">Delete</button></div></article>`).join('')}</div>${pager(r.page, r.pages, r.total)}`
          : emptyState({ title: 'No reviews here', body: 'Reviews from buyers will show up for moderation.' });
      } catch (e) { $('#list').innerHTML = errorState({ body: e.message }); $('#list [data-retry]')?.addEventListener('click', load); }
    };
    $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; st.status = b.dataset.s; st.page = 1; $$('#tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b))); load(); });
    on(root, 'click', '[data-page]', (e, b) => { st.page = +b.dataset.page; load(); });
    on(root, 'click', '[data-set]', async (e, b) => { try { await api.patch(`/api/admin/reviews/${b.dataset.set}`, { status: b.dataset.to }); toast('Review updated'); load(); } catch (x) { err(x); } });
    on(root, 'click', '[data-rdel]', async (e, b) => { if (!(await confirmDialog({ title: 'Delete this review?', body: 'This cannot be undone.', ok: 'Delete', danger: true }))) return; try { await api.del(`/api/admin/reviews/${b.dataset.rdel}`); toast('Review deleted'); load(); } catch (x) { err(x); } });
    load();
  },

  async settings() {
    root.innerHTML = head('Settings', 'Store details, payments and system status.') + `<div id="body">${skeletonRows(3)}</div>`;
    const [s, sys] = await Promise.all([api.get('/api/admin/settings'), api.get('/api/admin/system')]);
    const sc = (title, x, hint) => `<div class="sys ${x.ok ? 'ok' : 'warn'}"><div class="row spread"><b>${esc(title)}</b><span class="pill ${x.ok ? 'pill-good' : 'pill-warn'}">${x.ok ? (x.live === false ? 'Test / local' : 'Working') : 'Needs setup'}</span></div><span class="small">${esc(x.driver)}</span><span class="small muted">${esc(x.detail || '')}</span>${hint && !x.ok ? `<span class="small" style="color:var(--warn)">${esc(hint)}</span>` : ''}</div>`;
    const up = sys.uptimeSeconds; const upS = up > 3600 ? `${Math.floor(up / 3600)} h ${Math.floor((up % 3600) / 60)} min` : `${Math.floor(up / 60)} min`;
    $('#body').innerHTML = `<div class="set-grid">
      <section class="panel"><h3>Store</h3><form id="sf" class="stack" novalidate><div class="field"><label for="sn">Store name</label><input class="input" id="sn" value="${esc(s.store.name)}" maxlength="40"></div><div class="field"><label for="se">Support email</label><input class="input" id="se" type="email" value="${esc(s.store.supportEmail)}" placeholder="support@yourdomain.com"></div>
        <label class="check"><input type="checkbox" class="switch" id="ra" ${s.reviews.requireApproval ? 'checked' : ''}><span>Hold new reviews until I approve them</span></label><button class="btn btn-primary" type="submit">Save store</button></form></section>
      <section class="panel"><h3>Payments</h3><form id="pf" class="stack" novalidate><p class="small muted">Provider: <b style="color:var(--text)">${esc(s.payment.provider)}</b>${s.payment.provider === 'mock' ? '. Test mode: no real money moves.' : ''}</p>
        <div class="field"><label for="pk">Public key</label><input class="input" id="pk" value="${esc(s.payment.publicKey)}" autocomplete="off"></div>
        <div class="field"><label for="sk">Secret key</label><input class="input" id="sk" type="password" data-password-toggle-label="secret key" value="${esc(s.payment.secretKey)}" autocomplete="off" placeholder="${s.payment.hasSecretKey ? '' : 'Not set'}"></div>
        <div class="field"><label for="wk">Webhook signing secret</label><input class="input" id="wk" type="password" data-password-toggle-label="webhook secret" value="${esc(s.payment.webhookSecret)}" autocomplete="off" placeholder="${s.payment.hasWebhookSecret ? '' : 'Not set'}"></div>
        <div class="field"><label>Webhook URL</label><div class="row"><input class="input mono" readonly aria-label="Webhook URL" value="${esc(s.payment.webhookUrl)}" id="wu"><button type="button" class="btn" id="cp">Copy</button></div></div><button class="btn btn-primary" type="submit">Save payments</button></form></section>
      <section class="panel wide"><div class="row spread" style="margin-bottom:18px"><h3>System status</h3><button class="btn btn-sm" id="rf">${icon('refresh')}Re-check</button></div>
        <div class="sys-grid">${sc('Database', sys.database)}${sc('File storage', sys.storage)}${sc('Email', { ...sys.email, ok: true }, '')}${sc('Payments', sys.payment)}${sc('Google sign-in', sys.google)}
        <div class="sys ok"><b>Server</b><span class="small">Node ${esc(sys.node)} · ${esc(sys.environment)}</span><span class="small muted">Up ${esc(upS)} · sessions: ${esc(sys.sessions.driver)} · rate limit: ${esc(sys.rateLimit.driver)}</span></div></div></section>
      <section class="panel wide danger"><h3>Demo data</h3><p>The sample items, members and orders from <span class="mono">npm run seed</span> can be removed in one click before you go live. Your own items are not touched.</p><button class="btn btn-danger" id="clr" style="margin-top:18px">Remove demo data</button></section></div>`;
    $('#cp').onclick = async () => { try { await navigator.clipboard.writeText($('#wu').value); toast('Copied'); } catch { $('#wu').select(); toast('Press Ctrl+C to copy'); } };
    $('#rf').onclick = () => scope.go(location.href, { replace: true });
    $('#sf').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; showError(f, ''); const b = f.querySelector('button'); setBusy(b, true, 'Saving'); try { await api.put('/api/admin/settings', { store: { name: $('#sn').value, supportEmail: $('#se').value }, reviews: { requireApproval: $('#ra').checked } }); toast('Store saved'); } catch (x) { showError(f, x.message); } finally { setBusy(b, false); } });
    $('#pf').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; showError(f, ''); const b = f.querySelector('button[type=submit]'); setBusy(b, true, 'Saving'); try { await api.put('/api/admin/settings', { payment: { publicKey: $('#pk').value, secretKey: $('#sk').value, webhookSecret: $('#wk').value } }); toast('Payment settings saved'); } catch (x) { showError(f, x.message); } finally { setBusy(b, false); } });
    $('#clr').onclick = async () => { if (!(await confirmDialog({ title: 'Remove all demo data?', body: 'Sample items, members, orders and reviews are deleted for good.', ok: 'Remove demo data', danger: true }))) return; try { const r = await api.post('/api/admin/demo/clear'); toast(`Removed ${r.assets} demo items and their data`); } catch (x) { err(x); } };
  },
};

(async () => {
  me = await boot({ requireAdmin: true }); if (!me) return;
  try { await views[view](); fx(root); } catch (e) { if (!scope.signal.aborted) { root.insertAdjacentHTML('beforeend', `<div style="margin-top:24px">${errorState({ body: e.message })}</div>`); root.querySelector('[data-retry]')?.addEventListener('click', () => scope.go(location.href, { replace: true })); } }
})();

}
