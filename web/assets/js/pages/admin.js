import { boot as pageBoot, fx as pageFx } from '../lib/boot.js?v=20261128-catalog';
import { api as pageApi, qs } from '../lib/api.js?v=20261128-catalog';
import { $ as page$, $$ as page$$, esc, on as pageOn, money, date, dateTime, ago, num, compact, catLabel, cfg, setBusy, debounce, params } from '../lib/dom.js?v=20261128-catalog';
import { icon } from '../lib/icons.js?v=20261128-catalog';
import { barChart } from '../lib/charts.js?v=20261128-catalog';
import { toast as pageToast, confirmDialog as pageConfirmDialog, emptyState, errorState, statusPill, skeletonRows, stars } from '../lib/ui.js?v=20261128-catalog';
import { showError, fieldError } from '../lib/auth-ui.js?v=20261128-catalog';
import { previewHTML } from '../lib/preview.js?v=20261128-catalog';
import { retireDialog } from '../lib/motion.js?v=20261128-catalog';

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
    $('#k').innerHTML = `${cfg.paidEnabled ? '<div class="stat hi"><span class="k">Revenue</span><span class="v" title="${esc(m(k.revenue))}">${esc(mc(k.revenue))}</span><span class="d">${num(k.paidOrders)} paid orders</span></div>' : ''}
      <div class="stat"><span class="k">Members</span><span class="v">${num(k.users)}</span><span class="d">${num(k.verifiedUsers)} verified</span></div>
      <div class="stat"><span class="k">Downloads</span><span class="v">${num(k.downloads)}</span><span class="d">${num(k.freeDownloads)} of free items</span></div>
      <div class="stat hi2"><span class="k">Free items claimed</span><span class="v">${num(k.freeGets)}</span><span class="d">${num(k.published)} published, ${num(k.drafts)} drafts</span></div>`;
    const days = o.revenueByDay.map((d) => ({ label: new Date(d.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), full: new Date(d.day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), value: d.total }));
    $('#rest').innerHTML = `${cfg.paidEnabled && k.needsAttention ? `<div class="banner warn" style="margin-top:24px"><span><b>${k.needsAttention}</b> ${k.needsAttention === 1 ? 'order is' : 'orders are'} pending or failed.</span><a class="btn btn-sm" href="/admin/orders?status=pending">Review</a></div>` : ''}
      ${cfg.paidEnabled ? `<div class="ov-grid"><section class="panel"><h3>Revenue, last 30 days</h3><div id="rev" class="chart-slot"></div></section>
      <section class="panel"><h3>Best sellers</h3>${o.bestSellers.length ? `<ol class="olist rank">${o.bestSellers.map((b, i) => `<li><span class="rk">${i + 1}</span><div class="grow"><a href="/asset/${esc(b.slug)}"><b>${esc(b.title)}</b></a><span>${num(b.sales)} ${b.sales === 1 ? 'sale' : 'sales'}</span></div><div class="r"><b>${esc(m(b.revenue))}</b></div></li>`).join('')}</ol>` : '<p class="muted">No sales yet.</p>'}</section></div>` : ''}
      <div class="ov-grid even">${cfg.paidEnabled ? `<section class="panel flush"><div class="row spread" style="padding:20px 20px 4px"><h3>Recent orders</h3><a class="small" href="/admin/orders" style="color:var(--accent)">All orders</a></div><div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th>Item</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>${o.recentOrders.map((x) => `<tr><td><b>${esc(x.customer)}</b><small class="sub2">${esc(ago(x.createdAt))}</small></td><td>${esc(x.asset)}</td><td class="num">${esc(m(x.amount))}</td><td>${statusPill(x.status)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No orders yet.</td></tr>'}</tbody></table></div></section>` : ''}
      <section class="panel"><div class="row spread" style="margin-bottom:12px"><h3>Newest members</h3><a class="small" href="/admin/users" style="color:var(--accent)">All users</a></div><ul class="olist">${o.newestUsers.map((u) => `<li><span class="avatar sm">${esc(u.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</span><div class="grow"><b>${esc(u.name)}</b><span>${esc(u.email)}</span></div><div class="r"><span>${esc(ago(u.createdAt))}</span></div></li>`).join('')}</ul></section></div>`;
    if (cfg.paidEnabled) barChart($('#rev'), days, { label: 'Revenue', fmt: (v) => m(v), height: 300, width: 480, ticksEvery: 6, signal: scope.signal });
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
        $('#list').innerHTML = r.items.length ? table([{ h: 'Item' }, { h: 'Category' }, { h: 'Status' }, { h: 'Views', cls: 'num' }, { h: 'Downloads', cls: 'num' }, { h: '' }],
          r.items.map((a) => `<tr><td><div class="cell-asset"><div class="thumb acc-${esc(a.accent)}">${a.coverUrl ? `<img src="${esc(a.coverUrl)}" alt="" loading="lazy">` : `<i></i>`}</div><div><b>${esc(a.title)}</b><small class="sub2">/${esc(a.slug)}${a.isDemo ? ' · demo' : ''}</small></div></div></td><td>${esc(catLabel(a.category))}</td><td>${statusPill(a.status)}</td><td class="num">${num(a.views)}</td><td class="num">${num(a.downloads)}</td>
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
    scope.title(`${D ? 'Edit' : 'Add'} asset · ${cfg.storeName}`);
    const minor = 10 ** (cfg.minorUnits || 0);
    const ok = (t) => `<span class="pk-i good" aria-hidden="true">✓</span>${t}`; const warn = (t) => `<span class="pk-i warn" aria-hidden="true">!</span>${t}`; const bad = (t) => `<span class="pk-i bad" aria-hidden="true">×</span>${t}`; const wait = (t) => `<span class="pk-i wait" aria-hidden="true"></span>${t}`;
    const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

    // ---------- NEW: one zip, three small choices ----------
    if (!D) {
      root.innerHTML = head('Add an asset', 'Drop one ZIP. The demo, code, license and cover are found inside it, and the details are read from it.') + `
      <form id="f" class="pk-new panel stack" novalidate>
        <label class="pk-drop" id="drop" for="pack"><span class="pk-ico">${icon('upload')}</span><b id="pack-t">Choose the pack (.zip)</b><span class="muted small" id="pack-s">or drop it here. Demo + code + license in one file; a cover.mp4 or cover.png inside is used as the card cover.</span></label>
        <input id="pack" name="pack" type="file" accept=".zip,application/zip" hidden>
        <div class="two"><div class="field"><label for="category">Category</label><select class="select" id="category"><option value="">Pick for me (you can change it)</option>${cfg.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('')}</select></div>
          <div class="field"><label>Selling</label><p class="muted small" style="margin:6px 0 0">Every item is free while paid items are switched off. There is no price to set.</p></div></div>
        <div class="banner warn" id="err" hidden></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit" id="go">Upload and check</button>
        <p class="hint">After the upload you see what was found and whether the cover is ready. Nothing is public until you press Publish.</p>
      </form>`;
      const f = $('#f'); const input = $('#pack'); const drop = $('#drop');
      const free = { checked: true };   // paid items are off: everything uploaded is free
      const show = (file) => { $('#pack-t').textContent = file ? file.name : 'Choose the pack (.zip)'; $('#pack-s').textContent = file ? `${kb(file.size)} ready to upload` : 'or drop it here.'; drop.classList.toggle('has', !!file); };
      input.addEventListener('change', () => show(input.files[0]));
      ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', (e) => { const file = e.dataTransfer?.files?.[0]; if (file) { const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; show(file); } });
      // no price field while paid items are off, so nothing to wire up
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); const er = $('#err'); er.hidden = true; const file = input.files[0];
        const fail = (m) => { er.textContent = m; er.hidden = false; er.scrollIntoView({ block: 'nearest' }); };
        if (!file) return fail('Choose the ZIP pack first.');
        // no price check: paid items are switched off
        const fd = new FormData(); fd.append('pack', file, file.name);
        fd.append('isFree', 'true'); if ($('#category').value) fd.append('category', $('#category').value);
        const btn = $('#go'); setBusy(btn, true, 'Uploading and checking');
        try { const r = await api.form('POST', '/api/admin/assets', fd); toast('Pack uploaded'); scope.go(`/admin/assets/${r.asset.id}/edit`); }
        catch (x) { setBusy(btn, false); fail(x.message); }
      });
      return;
    }

    // ---------- EDIT: status first, details below ----------
    const acc = { violet: '#c4602c', blue: '#149668', teal: '#18b07a', lime: '#d7f50a', amber: '#ecac3e' };
    let poll = 0;
    const checks = () => {
      const a = D.asset; const p = D.pack; const rows = [];
      if (p) {
        rows.push(`<li>${ok(`Pack read: <b>${num(p.code.files)} file${p.code.files === 1 ? '' : 's'}</b> for customers (${kb(p.code.bytes)})${p.code.top?.length ? `<small class="sub2">${p.code.top.slice(0, 6).map((t) => `${esc(t.name)} ${t.files}`).join(' · ')}</small>` : ''}`)}</li>`);
        rows.push(`<li>${p.demo.found ? ok(`Demo found: <b>${esc(p.demo.dir + p.demo.entry)}</b> (${esc(p.demo.how)}), ${num(p.demo.files)} file${p.demo.files === 1 ? '' : 's'}. ${p.demo.partOfDownload ? 'It is part of the project, so customers get it too.' : 'Kept out of the customer download.'}`) : warn('No demo page. The card shows the cover only.')}</li>`);
        rows.push(`<li>${p.license.found ? ok(`License file: <b>${esc(p.license.path)}</b>`) : warn('No LICENSE file in the pack (the store license you pick still applies).')}</li>`);
      } else rows.push(`<li>${D.code ? ok(`Code: <b>${esc(D.code.filename)}</b> (${kb(D.code.size)})`) : bad('No code uploaded yet')}</li><li>${a.previewUrl ? ok('Live demo uploaded') : warn('No live demo')}</li>`);
      const cs = a.coverStatus;
      if (a.coverUrl || a.coverVideoUrl) rows.push(`<li>${ok(`Cover ready${a.coverVideoUrl ? ' (looping video)' : ' (picture)'}${a.coverNote === 'auto' ? ', made from your demo' : a.coverNote === 'pack' ? ', from your pack' : a.coverNote === 'manual' ? ', uploaded by you' : ''}`)}${a.coverNote && a.coverNote.startsWith('auto (') ? `<small class="sub2">${esc(a.coverNote)}</small>` : ''}</li>`);
      else if (cs === 'pending') rows.push(`<li>${wait('Making the cover from your demo… this takes about 15 seconds. You can keep this page open.')}</li>`);
      else rows.push(`<li>${bad(`No cover yet. ${esc(a.coverNote || 'Put cover.png or cover.mp4 in the pack, or upload a cover below.')}`)}</li>`);
      (p?.warnings || []).forEach((w) => rows.push(`<li>${warn(esc(w))}</li>`));
      return rows.join('');
    };
    const coverBox = () => { const a = D.asset; return a.coverVideoUrl ? `<video class="pk-cover" src="${esc(a.coverVideoUrl)}" ${a.coverUrl ? `poster="${esc(a.coverUrl)}"` : ''} muted loop playsinline autoplay></video>` : a.coverUrl ? `<img class="pk-cover" src="${esc(a.coverUrl)}" alt="Cover">` : `<div class="pk-cover none">${a.coverStatus === 'pending' ? '<i class="spin"></i>' : 'No cover'}</div>`; };
    const live = () => D.asset.status === 'published';
    const canPublish = () => !!(D.code && (D.asset.coverUrl || D.asset.coverVideoUrl));
    const paint = () => {
      const a = D.asset;
      $('#st').innerHTML = `<div class="row spread"><h3>${live() ? 'Live in the store' : 'Draft: not public yet'}</h3>${statusPill(a.status)}</div>
        <div class="pk-grid"><div>${coverBox()}</div><ul class="pk-list">${checks()}</ul></div>
        <div class="row pk-actions">
          ${live() ? '<button class="btn" id="unpub" type="button">Unpublish</button>' : `<button class="btn btn-primary" id="pub" type="button" ${canPublish() ? '' : 'disabled'}>Publish</button>`}
          <a class="btn" href="/explore" target="_blank" rel="noopener">See it on Explore</a><a class="btn" href="/asset/${esc(a.slug)}" target="_blank" rel="noopener">Open its page</a>
          ${D.asset.previewUrl ? `<button class="btn" id="regen" type="button" ${a.coverStatus === 'pending' ? 'disabled' : ''}>Make the cover again</button>` : ''}
          <label class="btn" for="newpack" role="button">Replace the pack</label><input id="newpack" type="file" accept=".zip,application/zip" hidden>
        </div>${!canPublish() && !live() ? '<p class="hint">Publish unlocks when the code is in and the cover is ready.</p>' : ''}`;
      if (a.coverStatus === 'pending' && !poll) poll = setInterval(refresh, 2000);
      if (a.coverStatus !== 'pending' && poll) { clearInterval(poll); poll = 0; }
    };
    const refresh = async () => { if (scope.signal.aborted) { clearInterval(poll); return; } try { D = await api.get(`/api/admin/assets/${id}`); paint(); } catch { /* try again on the next tick */ } };
    scope.signal.addEventListener('abort', () => clearInterval(poll));
    const a = D.asset;
    root.innerHTML = head(`Edit ${a.title}`, `<a href="/admin/assets" style="color:var(--accent)">Back to assets</a>`) + `
    <section class="panel stack pk-status" id="st" aria-live="polite"></section>
    <form id="f" class="af" data-unsaved-guard novalidate>
      <div class="af-main"><section class="panel stack"><h3>Details</h3>
        <div class="field"><label for="title">Title</label><input class="input" id="title" name="title" maxlength="80" value="${esc(a.title)}" required></div>
        <div class="field"><label for="category">Category</label><select class="select" id="category" required>${cfg.categories.map((c) => `<option value="${esc(c.id)}" ${a.category === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="summary">Short summary</label><input class="input" id="summary" maxlength="160" value="${esc(a.summary)}"><div class="hint">Shown on the card. <span id="sc">${(a.summary || '').length}</span> of 160.</div></div>
        <div class="field"><label for="description">Description</label><textarea class="textarea" id="description" rows="6" maxlength="5000">${esc(a.description)}</textarea></div>
        <div class="two"><div class="field"><label for="tags">Tags</label><input class="input" id="tags" value="${esc((a.tags || []).join(', '))}"></div><div class="field"><label for="techStack">Tech stack</label><input class="input" id="techStack" value="${esc((a.techStack || []).join(', '))}"></div></div>
      </section>
      <details class="panel more"><summary>More options</summary><div class="stack" style="margin-top:16px">
        <div class="field"><label for="slug">Web address</label><input class="input" id="slug" value="${esc(a.slug)}"><div class="hint">/asset/${esc(a.slug)}</div></div>
        <div class="field"><label for="license">License</label><select class="select" id="license">${cfg.licenses.map((l) => `<option value="${esc(l.id)}" ${a.license === l.id ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select></div>
        <div class="field"><label>Card colour</label><div class="swatches" role="radiogroup">${Object.entries(acc).map(([k, c]) => `<label class="sw"><input type="radio" name="accent" value="${k}" ${a.accent === k ? 'checked' : ''}><i style="background:${c}"></i><span class="sr">${k}</span></label>`).join('')}</div></div>
        <label class="check"><input type="checkbox" class="switch" id="featured" ${a.featured ? 'checked' : ''}><span>Feature on the home page</span></label>
        <div class="field"><label for="cover">Upload a cover yourself (picture or short MP4/WebM)</label><input class="input file" id="cover" type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"><div class="hint">Replaces the automatic cover. Video: 4 MB at most, about 6 seconds, no sound.</div></div>
      </div></details></div>
      <aside class="af-side"><section class="panel stack">
        ${cfg.paidEnabled ? `<h3>Price</h3><label class="check"><input type="checkbox" class="switch" id="isFree" ${a.isFree ? 'checked' : ''}><span>This item is free</span></label><div class="field" id="price-f"><label for="price">Price (${esc(cfg.currency)})</label><input class="input" id="price" inputmode="numeric" value="${a.isFree || !a.price ? '' : esc(String(a.price / minor))}"></div>` : '<h3>Free item</h3><p class="muted small" style="margin:0">Paid items are switched off, so there is no price to set and nothing to sell.</p>'}
        <div class="banner warn" id="ferr" hidden></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">Save changes</button></section>
        <section class="panel"><h3>Stats</h3><dl class="kv">${cfg.paidEnabled ? `<div><dt>Sales</dt><dd>${num(D.stats.sales)}</dd></div><div><dt>Revenue</dt><dd>${esc(money(D.stats.revenue))}</dd></div>` : ''}<div><dt>Members</dt><dd>${num(D.stats.owners)}</dd></div><div><dt>Views</dt><dd>${num(D.stats.views)}</dd></div><div><dt>Downloads</dt><dd>${num(D.stats.downloads)}</dd></div></dl></section></aside>
    </form>`;
    const f = $('#f'); const free = $('#isFree') || { checked: true }; const fe = (m) => { const e = $('#ferr'); e.textContent = m; e.hidden = !m; };
    const sync = () => { if ($('#price-f')) $('#price-f').hidden = free.checked; }; if ($('#isFree')) free.addEventListener('change', sync); sync();
    $('#summary').addEventListener('input', (e) => { $('#sc').textContent = e.target.value.length; });
    paint();
    const send = async (fd, msg) => { try { const r = await api.form('PATCH', `/api/admin/assets/${id}`, fd); toast(msg); await refresh(); return r; } catch (x) { toast(x.message, 'bad'); return null; } };
    on(root, 'click', '#pub', async (e, b) => { setBusy(b, true, 'Publishing'); const fd = new FormData(); fd.append('status', 'published'); const r = await send(fd, 'Published. It is live in the store now.'); if (!r) setBusy(b, false); });
    on(root, 'click', '#unpub', async (e, b) => { const fd = new FormData(); fd.append('status', 'draft'); await send(fd, 'Back to draft'); });
    on(root, 'click', '#regen', async (e, b) => { setBusy(b, true, 'Starting'); try { const r = await api.post(`/api/admin/assets/${id}/cover/regenerate`, {}); D.asset = { ...D.asset, ...r.asset }; await refresh(); } catch (x) { toast(x.message, 'bad'); setBusy(b, false); } });
    root.addEventListener('change', async (e) => { if (e.target.id !== 'newpack' || !e.target.files[0]) return; const fd = new FormData(); fd.append('pack', e.target.files[0], e.target.files[0].name); toast('Uploading the new pack…'); await send(fd, 'Pack replaced'); e.target.value = ''; }, { signal: scope.signal });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); fe('');
      if ($('#title').value.trim().length < 3) return fe('The title needs at least 3 characters.');
      if (cfg.paidEnabled && !free.checked && !(Number($('#price').value) > 0)) return fe('Enter a price above 0, or tick "This item is free".');
      const fd = new FormData();
      [['title', 'title'], ['slug', 'slug'], ['category', 'category'], ['summary', 'summary'], ['description', 'description'], ['tags', 'tags'], ['techStack', 'techStack'], ['license', 'license']].forEach(([k, i]) => fd.append(k, $(`#${i}`).value));
      fd.append('accent', f.querySelector('[name=accent]:checked')?.value || 'violet'); fd.append('featured', $('#featured').checked ? 'true' : 'false'); fd.append('isFree', cfg.paidEnabled ? (free.checked ? 'true' : 'false') : 'true');
      if (!free.checked) fd.append('price', String(Math.round(Number($('#price').value) * minor)));
      const cv = $('#cover').files[0]; if (cv) fd.append('cover', cv, cv.name);
      const btn = f.querySelector('[type=submit]'); setBusy(btn, true, 'Saving');
      try { await api.form('PATCH', `/api/admin/assets/${id}`, fd); delete f.dataset.unsaved; toast('Changes saved'); await refresh(); $('#cover').value = ''; } catch (x) { fe(x.message); }
      setBusy(btn, false);
    });
  },

  async orders() {
    if (!cfg.paidEnabled) { root.innerHTML = head('Orders', 'Paid items are switched off, so there are no orders.'); return; }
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
