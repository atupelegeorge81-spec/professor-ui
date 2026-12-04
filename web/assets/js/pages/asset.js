import { boot as pageBoot, fx as pageFx, getUser } from '../lib/boot.js?v=20261204-demos';
import { api as pageApi } from '../lib/api.js?v=20261204-demos';
import { $ as page$, $$ as page$$, esc, on as pageOn, money, date, catLabel, cfg, bytes, num } from '../lib/dom.js?v=20261204-demos';
import { icon } from '../lib/icons.js?v=20261204-demos';
import { previewHTML, fitPreview } from '../lib/preview.js?v=20261204-demos';
import { swapPanel } from '../lib/motion.js?v=20261204-demos';
import { assetCard } from '../lib/cards.js?v=20261204-demos';
import { toast as pageToast, stars, emptyState, errorState } from '../lib/ui.js?v=20261204-demos';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const $$ = (selector, root = scope.root) => page$$(selector, root);
  const on = (root, event, selector, fn) => pageOn(root === document ? scope.root : root, event, selector, fn);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const fx = (root = scope.root) => { if (!scope.signal.aborted) pageFx(root); };
  const api = pageApi.withScope(scope);
  const toast = (...args) => { if (!scope.signal.aborted) pageToast(...args); };


boot();
const slug = decodeURIComponent(location.pathname.split('/')[2] || '');
const root = $('#asset-root');
const requestedTab = location.hash.replace('#', '');
let D = null; let codeData = null; let tab = ['about', 'code', 'reviews'].includes(requestedTab) ? requestedTab : 'about'; let tabRequest = 0; let fileRequest = 0;
const fileCache = new Map();
const DEVICES = { desktop: { w: 1280, ratio: '16/10', max: '100%' }, tablet: { w: 820, ratio: '4/3', max: '640px' }, mobile: { w: 390, ratio: '9/17', max: '300px' } };
let device = 'desktop';

async function load() {
  try { D = await api.get(`/api/assets/${encodeURIComponent(slug)}`); }
  catch (e) {
    root.innerHTML = e.status === 404 || e.status === 403
      ? `<div style="margin:72px 0">${emptyState({ title: 'This item is not available', body: 'It may have been renamed or taken down. Browse the library to find something similar.', mood: 'sad', action: '<a class="btn btn-primary" href="/explore">Browse the library</a>' })}</div>`
      : `<div style="margin:72px 0">${errorState({ body: e.message })}</div>`;
    return;
  }
  scope.title(`${D.asset.title} · ${cfg.storeName}`);
  render();
  const [codeRes, rel] = await Promise.all([api.get(`/api/assets/${encodeURIComponent(slug)}/code`).catch(() => null), api.get(`/api/assets?category=${D.asset.category}&limit=5&sort=popular`).catch(() => ({ items: [] }))]);
  codeData = codeRes;
  fileCache.clear();
  if (codeRes && !codeRes.locked && codeRes.file) fileCache.set(codeRes.file.path, codeRes);
  renderTab(); related(rel.items.filter((a) => a.id !== D.asset.id).slice(0, 4));
}

function buyBox() {
  const a = D.asset, acc = D.access;
  let action;
  if (acc.demo) action = `<button class="btn btn-primary btn-lg btn-block" disabled>Read-only demo</button><p class="small muted center">Purchases, claiming and downloads are disabled in demo.</p>`;
  else if (acc.owned) action = `<button class="btn btn-primary btn-lg btn-block" data-act="download">${icon('download')}Download ZIP</button><p class="small muted center">In your library. Download any time.</p>`;
  else if (a.isFree) action = `<button class="btn btn-primary btn-lg btn-block" data-act="claim">Get free code</button><p class="small muted center">${acc.loggedIn ? 'Added to your library instantly.' : 'A free account is all you need.'}</p>`;
  else if (!cfg.paidEnabled) action = `<button class="btn btn-primary btn-lg btn-block" disabled>Not available yet</button><p class="small muted center">This project is free. Sign in to download it.</p>`;
  else if (cfg.checkoutAvailable === false) action = `<button class="btn btn-primary btn-lg btn-block" disabled>Paid checkout unavailable</button><p class="small muted center">You can still inspect this project's preview and code sample.</p>`;
  else action = `<button class="btn btn-primary btn-lg btn-block" data-act="buy">Buy now</button><p class="small muted center">One-time payment.</p>`;
  const warn = acc.loggedIn && !acc.verified ? `<div class="banner warn"><span><b>Confirm your email</b> to buy or download.</span><a class="btn btn-sm" href="/verify-email">Confirm</a></div>` : '';
  return `<aside class="buy card" aria-label="Get this item">
    ${cfg.paidEnabled ? `<div class="price-big">${a.isFree ? '<span style="color:var(--teal)">Free</span>' : esc(money(a.price))}</div>` : ''}
    ${warn}${action}
    <button class="btn btn-block" data-act="save" aria-pressed="${acc.saved}" ${acc.demo ? 'disabled' : ''}>${icon('bookmark')}<span>${acc.saved ? 'Saved' : 'Save for later'}</span></button>
    <ul class="list-check">
      <li>${icon('check')}<span>Full source code as a ZIP</span></li>
      <li>${icon('check')}<span>The live preview is the real project</span></li>
      <li>${icon('check')}<span>${esc(D.license ? D.license.label : 'Standard')} licence: ${esc(D.license ? D.license.blurb : '')}</span></li>
    </ul>
    <dl class="kv"><div><dt>Category</dt><dd><a href="/c/${esc(a.category)}">${esc(catLabel(a.category))}</a></dd></div><div><dt>Added</dt><dd>${esc(date(a.publishedAt || a.createdAt))}</dd></div><div><dt>Downloads</dt><dd>${num(a.downloads || 0)}</dd></div>${codeData ? `<div><dt>Files</dt><dd>${codeData.files.length}</dd></div>` : ''}<div><dt>Reviews</dt><dd><span style="display:inline-flex;align-items:center;gap:6px">${icon('star', 'width="16" height="16" style="color:var(--accent)"')}<span>${num(a.ratingCount || 0)}</span></span></dd></div></dl>
  </aside>`;
}

function stage() {
  const a = D.asset, d = DEVICES[device];
  const inner = a.previewUrl ? previewHTML(a, { live: true, ratio: d.ratio, w: d.w }) : previewHTML(a, { ratio: d.ratio });
  const testTag = (a.tags || []).find((t) => /^test:/.test(t));
  const chip = testTag ? `<span class="pill ${testTag === 'test:pass' ? 'pill-good' : testTag === 'test:failed' ? 'pill-warn' : ''}" title="Live-kit automated test status">${testTag.slice(5).toUpperCase()}</span>` : '';
  return `<div class="stage card-2"><div class="stage-bar"><div class="dots"><i></i><i></i><i></i></div><span class="stage-title">${esc(a.title)}</span>${chip}
    ${a.previewUrl ? `<div class="seg" role="group" aria-label="Preview size">${Object.keys(DEVICES).map((k) => `<button data-dev="${k}" aria-pressed="${k === device}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div><a class="icon-btn" href="${esc(a.previewUrl)}" target="_blank" rel="noopener" aria-label="Open the preview in a new tab">${icon('external')}</a>` : ''}</div>
    <div class="stage-body"><div class="stage-frame" style="max-width:${d.max}">${inner}</div></div></div>`;
}

function render() {
  const a = D.asset;
  root.innerHTML = `
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/explore">Explore</a><span>/</span><a href="/c/${esc(a.category)}">${esc(catLabel(a.category))}</a><span>/</span><span aria-current="page">${esc(a.title)}</span></nav>
  ${D.draft ? `<div class="banner warn" style="margin-bottom:24px"><span><b>Draft.</b> Only admins can see this item. <a href="/admin/assets">Manage in admin</a></span></div>` : ''}
  <div class="asset-grid">
    <div class="asset-main">
      <header class="asset-head"><h1 class="h-page">${esc(a.title)}</h1><p class="lead">${esc(a.summary)}</p>
        <div class="row row-wrap" style="gap:14px">${stars(a.ratingAvg, a.ratingCount)}<span class="muted">${num(a.owners)} members</span>${(a.techStack || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div></header>
      <div id="stage-slot">${stage()}</div>
      <div class="tabs" role="tablist" aria-label="Item details" id="tabs"><button id="tab-about" role="tab" aria-controls="tab-body" data-tab="about">About</button><button id="tab-code" role="tab" aria-controls="tab-body" data-tab="code">Code</button><button id="tab-reviews" role="tab" aria-controls="tab-body" data-tab="reviews">Reviews${a.ratingCount ? ` (${a.ratingCount})` : ''}</button></div>
      <div id="tab-body" class="tab-body" role="tabpanel"></div>
    </div>
    <div class="asset-side" id="buy-slot">${buyBox()}</div>
  </div>
  <section class="related" id="related" hidden><h2>More like this</h2><div class="grid grid-4" id="related-grid" style="margin-top:28px"></div></section>`;
  fx(root); syncTab();
}

function syncTab() {
  $$('#tabs [role=tab]').forEach((b) => { const selected = b.dataset.tab === tab; b.setAttribute('aria-selected', String(selected)); b.tabIndex = selected ? 0 : -1; });
  $('#tab-body')?.setAttribute('aria-labelledby', `tab-${tab}`);
}

async function renderTab() {
  const request = ++tabRequest;
  syncTab();
  const body = $('#tab-body'); const a = D.asset;
  if (tab === 'about') {
    const paras = String(a.description || a.summary).split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    body.innerHTML = `<div class="prose">${paras}</div>
      ${(a.tags || []).length ? `<div class="row row-wrap" style="margin-top:24px">${a.tags.map((t) => `<a class="tag" href="/explore?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>` : ''}
      ${codeData ? `<h3 style="margin:36px 0 14px">What is in the download</h3><ul class="filelist cols">${codeData.files.slice(0, 12).map((f) => `<li>${icon('code')}<span class="mono">${esc(f.path)}</span><small>${bytes(f.size)}</small></li>`).join('')}</ul>` : ''}`;
  } else if (tab === 'code') {
    if (!codeData) { body.innerHTML = errorState({ title: 'Code is not available yet', body: 'This item has no code file attached.', retry: false }); return; }
    body.innerHTML = viewerHTML(codeData);
  } else await reviewsTab(request);
}

function viewerHTML(v) {
  const content = v.locked ? v.snippet.content : (v.file ? v.file.content || v.file.note : '');
  const cur = v.locked ? v.snippet.path : (v.file ? v.file.path : '');
  const wm = v.watermark ? `<div class="wm" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<span style="left:${(i % 4) * 280 - 120}px;top:${Math.floor(i / 4) * 150 + 60}px">${esc(v.watermark)}</span>`).join('')}</div>` : '';
  return `<div class="viewer ${v.locked ? 'is-locked' : ''}" id="viewer">
    <div class="files" role="listbox" aria-label="Files">${v.files.map((f) => `<button data-file="${esc(f.path)}" aria-current="${f.path === cur}" ${v.locked && f.path !== cur ? 'disabled' : ''}>${esc(f.path)}</button>`).join('')}</div>
    <div class="${v.locked ? 'locked' : ''}" style="position:relative;min-width:0"><pre tabindex="0"><code>${esc(content)}</code></pre>${wm}</div>
    ${v.locked ? `<div class="lock-cta"><div>${icon('lock', 'width="20" height="20" style="display:inline;vertical-align:-4px;margin-right:8px"')}<b>${D.access.demo ? 'Full code is not available in demo' : (D.asset.isFree || !cfg.paidEnabled) ? 'Get this free project to download the full source code.' : 'Buy this project to download the full source code.'}</b><div class="small muted">Only the first ${esc(String(v.snippet.content.split('\n').length))} lines are shown in this preview.</div></div>${D.access.demo ? '' : `<button class="btn btn-primary btn-sm" data-act="${D.asset.isFree || !cfg.paidEnabled ? 'claim' : 'buy'}" ${!D.asset.isFree && cfg.checkoutAvailable === false ? 'disabled' : ''}>${D.asset.isFree || !cfg.paidEnabled ? 'Get free code' : (cfg.checkoutAvailable === false ? 'Paid checkout unavailable' : 'Buy now')}</button>`}</div>` : ''}
  </div>`;
}

function selectViewerFile(viewer, path) {
  viewer.querySelectorAll('[data-file]').forEach((button) => button.setAttribute('aria-current', String(button.dataset.file === path)));
}

function paintViewerFile(viewer, v) {
  selectViewerFile(viewer, v.file ? v.file.path : '');
  const code = viewer.querySelector('pre code');
  if (code) code.textContent = v.file ? v.file.content || v.file.note || '' : '';
}

async function reviewsTab(request) {
  const body = $('#tab-body'); body.innerHTML = `<div class="skel" style="height:120px"></div>`;
  const r = await api.get(`/api/assets/${encodeURIComponent(slug)}/reviews`).catch(() => null);
  // A slow response must not replace a different tab after rapid switching.
  if (scope.signal.aborted || !body.isConnected || request !== tabRequest || tab !== 'reviews') return;
  if (!r) { body.innerHTML = errorState({ title: 'Reviews did not load' }); return; }
  const acc = D.access; const mine = D.myReview;
  const form = acc.canReview ? `<form class="card review-form" id="review-form" ${mine ? 'hidden' : ''}><h3>${mine ? 'Your review' : 'Rate this item'}</h3>
      <div class="rate" role="radiogroup" aria-label="Rating">${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="rating" id="r${n}" value="${n}" ${mine && mine.rating === n ? 'checked' : ''}><label for="r${n}" title="${n} star${n > 1 ? 's' : ''}">${icon('star')}</label>`).join('')}</div>
      <div class="field"><label for="rb">Review <span class="small muted">(optional)</span></label><textarea class="textarea" id="rb" name="body" maxlength="1500" placeholder="What did you use it for?">${esc(mine ? mine.body : '')}</textarea></div>
      <div id="review-err" class="err" role="alert"></div>
      <div class="row"><button class="btn btn-primary" type="submit">${mine ? 'Update review' : 'Post review'}</button>${mine ? '<button class="btn btn-ghost" type="button" data-act="del-review">Delete</button>' : ''}</div>
      ${mine && mine.status === 'pending' ? '<p class="small muted">Waiting for approval before it shows publicly.</p>' : ''}</form>`
    : `<div class="banner"><span>Only members who own this item can review it.</span></div>`;
  const edit = acc.canReview && mine ? '<button class="linklike" type="button" id="edit-review" aria-expanded="false" aria-controls="review-form">Edit your review</button>' : '';
  body.innerHTML = `<div class="rev-sum"><div class="rev-avg">${r.count ? Number(r.avg).toFixed(1) : '–'}</div><div>${stars(r.avg, 0)}<div class="small muted">${r.count} ${r.count === 1 ? 'review' : 'reviews'}</div></div></div>
    <div class="rev-list">${r.reviews.length ? r.reviews.map((x) => `<article class="rev"><div class="row spread"><b>${esc(x.author)}</b><span class="small muted">${esc(date(x.createdAt))}</span></div><div>${stars(x.rating, 0)}</div>${x.body ? `<p>${esc(x.body)}</p>` : ''}</article>`).join('') : '<p class="muted">No reviews yet. Be the first once you have used it.</p>'}</div>${edit}${form}`;
}

function related(items) { if (!items.length) return; $('#related').hidden = false; $('#related-grid').innerHTML = items.map((a) => assetCard(a)).join(''); fx($('#related')); }

async function download(btn) {
  btn.setAttribute('aria-busy', 'true');
  try {
    const r = await api.get(`/api/assets/${encodeURIComponent(slug)}/download-url`);
    const u = new URL(r.url, location.origin);
    location.href = u.pathname.startsWith('/storage/signed/') ? u.pathname : u.href;
    toast('Downloading');
  } catch (e) { toast(e.message, 'bad'); } finally { btn.removeAttribute('aria-busy'); }
}

on(document, 'click', '[data-act]', async (e, b) => {
  const act = b.dataset.act; const acc = D.access;
  if (act === 'download') return download(b);
  if (act === 'buy') { if (!acc.loggedIn) return scope.go(`/login?next=${encodeURIComponent('/checkout/' + slug)}`); if (!acc.verified) return scope.go('/verify-email'); return scope.go(`/checkout/${slug}`); }
  if (act === 'claim') {
    if (!acc.loggedIn) return scope.go(`/login?next=${encodeURIComponent(location.pathname)}`);
    if (!acc.verified) return scope.go('/verify-email');
    b.setAttribute('aria-busy', 'true');
    try { await api.post(`/api/assets/${encodeURIComponent(slug)}/claim`); toast('Added to your library'); await load(); } catch (err) { toast(err.message, 'bad'); b.removeAttribute('aria-busy'); }
  }
  if (act === 'save') {
    if (!acc.loggedIn) return scope.go(`/login?next=${encodeURIComponent(location.pathname)}`);
    try { await (acc.saved ? api.del : api.post)(`/api/assets/${encodeURIComponent(slug)}/save`); acc.saved = !acc.saved; $('#buy-slot').innerHTML = buyBox(); toast(acc.saved ? 'Saved to your library' : 'Removed from saved'); } catch (err) { toast(err.message, 'bad'); }
  }
  if (act === 'del-review') { try { await api.del(`/api/assets/${encodeURIComponent(slug)}/reviews`); D.myReview = null; toast('Review deleted'); load(); } catch (err) { toast(err.message, 'bad'); } }
});
on(document, 'click', '[data-tab]', (e, b) => {
  if (tab === b.dataset.tab) return;
  tab = b.dataset.tab; ++tabRequest; syncTab();
  history.replaceState(history.state, '', `#${tab}`); window.dispatchEvent(new Event('pui:historychange'));
  swapPanel($('#tab-body'), () => { void renderTab(); }, scope.signal);
});
on(document, 'click', '[data-dev]', (e, b) => {
  const next = DEVICES[b.dataset.dev]; if (!next || device === b.dataset.dev) return;
  device = b.dataset.dev;
  $$('#stage-slot .seg button').forEach((button) => button.setAttribute('aria-pressed', String(button === b)));
  // Keep the iframe alive: resize its existing viewport rather than replacing
  // the whole stage (which used to reload the running preview every time).
  const frame = $('#stage-slot .stage-frame'); const preview = frame?.querySelector('.pv');
  if (frame) frame.style.maxWidth = next.max;
  if (preview) { preview.style.aspectRatio = next.ratio; preview.dataset.w = String(next.w); fitPreview(preview); }
});
on(document, 'click', '[data-file]', async (e, b) => {
  if (!codeData || codeData.locked) return;
  const viewer = b.closest('.viewer');
  if (!viewer || b.getAttribute('aria-current') === 'true') return;
  const path = b.dataset.file, previous = codeData;
  const request = ++fileRequest, currentTab = tabRequest, pre = viewer.querySelector('pre');

  // Respond to the tap before the network. Only the code text is replaced, so
  // the horizontally scrolled file strip and the running preview stay put.
  selectViewerFile(viewer, path);
  const cached = fileCache.get(path);
  if (cached) { codeData = cached; paintViewerFile(viewer, cached); pre?.removeAttribute('aria-busy'); return; }
  if (pre) {
    pre.setAttribute('aria-busy', 'true');
    pre.scrollTop = pre.scrollLeft = 0;
    const code = pre.querySelector('code');
    if (code) code.textContent = `Loading ${path}…`;
  }
  try {
    const v = await api.get(`/api/assets/${encodeURIComponent(slug)}/code?file=${encodeURIComponent(path)}`);
    fileCache.set(path, v);
    if (scope.signal.aborted || !viewer.isConnected || tab !== 'code' || currentTab !== tabRequest || request !== fileRequest) return;
    codeData = v; paintViewerFile(viewer, v);
  } catch (err) {
    if (scope.signal.aborted || !viewer.isConnected || request !== fileRequest) return;
    codeData = previous; paintViewerFile(viewer, previous); toast(err.message, 'bad');
  } finally {
    if (viewer.isConnected && request === fileRequest) pre?.removeAttribute('aria-busy');
  }
});
on(document, 'click', '#edit-review', (e, b) => {
  const form = $('#review-form'); if (!form) return;
  const opening = form.hidden; form.hidden = !opening;
  b.setAttribute('aria-expanded', String(opening));
  b.textContent = opening ? 'Close review editor' : 'Edit your review';
});
on(document, 'submit', '#review-form', async (e, f) => {
  e.preventDefault(); const fd = new FormData(f); const err = $('#review-err'); err.textContent = '';
  if (!fd.get('rating')) { err.textContent = 'Pick a star rating first.'; return; }
  try { await api.post(`/api/assets/${encodeURIComponent(slug)}/reviews`, { rating: Number(fd.get('rating')), body: String(fd.get('body') || '') }); toast('Review saved'); await load(); } catch (ex) { err.textContent = ex.message; }
});
on(document, 'click', '[data-retry]', () => load());
load();

}
