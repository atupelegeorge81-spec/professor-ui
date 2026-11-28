import { boot as pageBoot, fx as pageFx, getUser } from '../lib/boot.js?v=20261128-video2';
import { api as pageApi, qs } from '../lib/api.js?v=20261128-video2';
import { $ as page$, $$ as page$$, esc, params, debounce, on as pageOn, cfg } from '../lib/dom.js?v=20261128-video2';
import { assetCard } from '../lib/cards.js?v=20261128-video2';
import { ACC } from '../lib/cards.js?v=20261128-video2';
import { previewHTML } from '../lib/preview.js?v=20261128-video2';
import { skeletonCards, errorState, emptyState } from '../lib/ui.js?v=20261128-video2';
import { scrollBehavior } from '../lib/motion.js?v=20261128-video2';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const $$ = (selector, root = scope.root) => page$$(selector, root);
  const on = (root, event, selector, fn) => pageOn(root === document ? scope.root : root, event, selector, fn);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const fx = (root = scope.root) => { if (!scope.signal.aborted) pageFx(root); };
  const api = pageApi.withScope(scope);


boot();
const inCat = location.pathname.startsWith('/c/');
const fixedCat = inCat ? decodeURIComponent(location.pathname.split('/')[2] || '') : '';
const p = params();
// The price filter only exists while paid items are switched on.
const state = { q: p.q || '', category: fixedCat || p.category || '', price: cfg.paidEnabled ? (p.price || '') : '', sort: p.sort || 'newest', tag: p.tag || '', page: Number(p.page) || 1 };
let isAdmin = false; let facets = null; let saved = new Set(); let seq = 0;

function sync() {
  const q = qs({ q: state.q, category: inCat ? '' : state.category, price: state.price, sort: state.sort === 'newest' ? '' : state.sort, tag: state.tag, page: state.page > 1 ? state.page : '' });
  history.replaceState(history.state, '', location.pathname + q);
  window.dispatchEvent(new Event('pui:historychange'));
}
function chips() {
  if (!facets || inCat) { if (inCat && facets) $('#cat-chips').innerHTML = [{ id: '', label: 'All items', count: facets.total }, ...facets.categories].map((c) => c.id === '' ? `<a class="chip" href="/explore">All items <span class="n">${c.count}</span></a>` : `<a class="chip${c.id === fixedCat ? ' on' : ''}" href="/c/${esc(c.id)}">${esc(c.label)} <span class="n">${c.count}</span></a>`).join(''); return; }
  $('#cat-chips').innerHTML = [{ id: '', label: 'All', count: facets.total }, ...facets.categories].map((c) => `<button class="chip" data-cat="${esc(c.id)}" aria-pressed="${state.category === c.id}">${esc(c.label)} <span class="n">${c.count}</span></button>`).join('');
}
function controls() {
  $$('#price-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.price === state.price)));
  $('#sort').value = state.sort; $('#q') && ($('#q').value = state.q);
  $('#active-tag').innerHTML = state.tag ? `<button class="chip on" data-clear-tag>Tag: ${esc(state.tag)} &times;</button>` : '';
}
async function load() {
  if (scope.signal.aborted) return;
  const my = ++seq; sync(); controls(); chips();
  $('#results').setAttribute('aria-busy', 'true');
  $('#results').innerHTML = skeletonCards(8); $('#pager').innerHTML = '';
  try {
    const r = await api.get('/api/assets' + qs({ drafts: isAdmin ? '1' : '', q: state.q, category: state.category, price: state.price, sort: state.sort, tag: state.tag, page: state.page, limit: 12 }));
    if (my !== seq) return;
    $('#result-count').textContent = r.total ? `${r.total} ${r.total === 1 ? 'item' : 'items'}` : '';
    if (!r.items.length) {
      const filtered = state.q || state.price || state.tag || (!inCat && state.category);
      const emptyCategory = inCat && !filtered;
      $('#results').innerHTML = `<div style="grid-column:1/-1">${emptyState({ title: emptyCategory ? 'No projects in this category yet' : filtered ? 'No projects found' : 'Nothing here yet', body: emptyCategory ? 'Browse all projects to see what is available.' : filtered ? 'Change your search or clear a filter.' : 'There are no projects available yet.', mood: 'confused', action: filtered ? '<button class="btn btn-primary" data-reset>Clear filters</button>' : '<a class="btn btn-primary" href="/explore">Browse everything</a>' })}</div>`;
      return;
    }
    $('#results').innerHTML = r.items.map((a) => assetCard(a, { saved: saved.has(a.id), admin: isAdmin })).join('');
    fx($('#results'));
    pager(r);
  } catch (e) {
    if (my !== seq) return;
    $('#results').innerHTML = `<div style="grid-column:1/-1">${errorState({ title: 'We could not load the library', body: e.message })}</div>`;
  } finally {
    if (my === seq && !scope.signal.aborted) $('#results')?.setAttribute('aria-busy', 'false');
  }
}
// Four page numbers around the current one, like every list on the web.
// Printing all of them filled the screen with 374 buttons on a phone.
function pager(r) {
  if (r.pages <= 1) return;
  const b = (n, label, o = {}) => `<button data-page="${n}" ${o.cur ? 'aria-current="page"' : ''} ${o.dis ? 'disabled' : ''} aria-label="${o.aria || `Page ${n}`}">${label}</button>`;
  const WINDOW = 4;
  let start = Math.max(1, r.page - Math.floor(WINDOW / 2));
  const end = Math.min(r.pages, start + WINDOW - 1);
  start = Math.max(1, end - WINDOW + 1);
  let h = b(r.page - 1, '&lsaquo;', { dis: r.page === 1, aria: 'Previous page' });
  for (let i = start; i <= end; i++) h += b(i, i, { cur: i === r.page });
  h += b(r.page + 1, '&rsaquo;', { dis: r.page === r.pages, aria: 'Next page' });
  $('#pager').innerHTML = h;
}

async function init() {
  const [f, user] = await Promise.all([api.get('/api/assets/facets').catch(() => null), getUser()]);
  if (scope.signal.aborted) return;
  facets = f; isAdmin = !!(user && user.role === 'admin' && !user.readOnlyDemo);
  if (user && !isAdmin) { const s = await api.get('/api/me/saved').catch(() => ({ items: [] })); if (scope.signal.aborted) return; saved = new Set(s.items.map((a) => a.id)); }
  if (inCat) {
    const c = facets && facets.categories.find((x) => x.id === fixedCat);
    if (!c) { scope.go('/404-category', { replace: true }); return; }
    scope.title(`${c.label} · ${cfg.storeName}`);
    const acc = ACC[c.id] || 'violet';
    const sample = (await api.get(`/api/assets?category=${c.id}&limit=1&sort=popular`).catch(() => ({ items: [] }))).items[0];
    if (scope.signal.aborted) return;
    $('#cat-head').innerHTML = `<div class="cat-block acc-${acc}"><div class="cb-copy"><span class="count">${c.count} ${c.count === 1 ? 'item' : 'items'}</span><h1 class="h-page">${esc(c.label)}</h1><p class="lead">${esc(c.blurb)}</p></div><div class="cb-art">${sample ? previewHTML(sample, { ratio: '16/10' }) : ''}</div></div>`;
    fx($('#cat-head'));
  }
  load();
}
on(document, 'click', '[data-cat]', (e, b) => { state.category = b.dataset.cat; state.page = 1; load(); });
on(document, 'click', '#price-tabs button', (e, b) => { state.price = b.dataset.price; state.page = 1; load(); });
// The body also has data-page for routing; only pagination buttons should reload results.
on(document, 'click', '#pager button[data-page]', (e, b) => { state.page = Number(b.dataset.page); load(); scrollTo({ top: $('.list-wrap').offsetTop - 80, behavior: scrollBehavior() }); });
on(document, 'click', '[data-clear-tag]', () => { state.tag = ''; state.page = 1; load(); });
on(document, 'click', '[data-reset]', () => { state.q = ''; state.price = ''; state.tag = ''; if (!inCat) state.category = ''; state.page = 1; load(); });
on(document, 'click', '[data-retry]', () => load());
$('#sort').addEventListener('change', (e) => { state.sort = e.target.value; state.page = 1; load(); });
const form = $('#search-form');
if (form) {
  form.addEventListener('submit', (e) => { e.preventDefault(); state.q = $('#q').value.trim(); state.page = 1; load(); });
  const queueSearch = debounce(() => { state.q = $('#q').value.trim(); state.page = 1; load(); }, 350);
  // Keep new input in state immediately. Otherwise the initial facets request
  // can finish during the debounce window and overwrite what the visitor typed.
  $('#q').addEventListener('input', (e) => { state.q = e.target.value; state.page = 1; queueSearch(); });
}
init();

}
