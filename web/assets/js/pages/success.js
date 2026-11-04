import { boot as pageBoot } from '../lib/boot.js?v=20261104-googlecancel1';
import { api as pageApi } from '../lib/api.js?v=20261104-googlecancel1';
import { $ as page$, esc, money, dateTime, cfg } from '../lib/dom.js?v=20261104-googlecancel1';
import { icon } from '../lib/icons.js?v=20261104-googlecancel1';
import { mascot } from '../lib/mascot.js?v=20261104-googlecancel1';
import { errorState, toast as pageToast } from '../lib/ui.js?v=20261104-googlecancel1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const api = pageApi.withScope(scope);
  const toast = (...args) => { if (!scope.signal.aborted) pageToast(...args); };


boot({ requireUser: true });
const number = decodeURIComponent(location.pathname.split('/')[2] || '');
const root = $('#ok-root');
let tries = 0;
let pollTimer;
scope.onCleanup(() => clearTimeout(pollTimer));

async function load() {
  let o;
  try { o = (await api.get(`/api/checkout/${encodeURIComponent(number)}`)).order; }
  catch (e) { root.innerHTML = `<div style="margin:72px 0">${errorState({ title: e.status === 404 ? 'We cannot find that order' : undefined, body: e.status === 404 ? 'Check the link, or open your purchases to see all orders.' : e.message })}</div>`; root.querySelector('[data-retry]')?.addEventListener('click', load); return; }
  if (o.status === 'pending' && tries++ < 8) { view(o, 'wait'); pollTimer = setTimeout(load, 1500); return; }
  view(o, o.status === 'paid' ? 'ok' : o.status === 'pending' ? 'wait' : o.status === 'refunded' ? 'refunded' : 'fail');
}
function view(o, k) {
  scope.title(`${k === 'ok' ? 'Payment received' : 'Order'} · ${cfg.storeName}`);
  const head = {
    ok: ['Payment received. It is yours.', `Thank you. A receipt is saved under Purchases and the code is in your library.`, 'sparkle'],
    wait: ['Confirming your payment', 'This usually takes a few seconds. You can leave this page open.', 'think'],
    fail: ['The payment did not go through', o.failureReason ? `${o.failureReason} No money was taken.` : 'No money was taken.', 'sad'],
    refunded: ['This order was refunded', 'The item has been removed from your library.', 'sad'],
  }[k];
  root.innerHTML = `<section class="card ok-card">
    <div class="ok-mascot">${mascot({ size: 96, mood: head[2], shadow: true })}</div>
    <h1 class="h-page">${esc(head[0])}</h1><p class="lead" style="margin-inline:auto">${esc(head[1])}</p>
    <dl class="kv ok-kv"><div><dt>Item</dt><dd>${esc(o.assetTitle)}</dd></div><div><dt>Order</dt><dd class="mono">${esc(o.number)}</dd></div><div><dt>Amount</dt><dd>${esc(money(o.amount))}</dd></div>${o.cardLast4 ? `<div><dt>Card</dt><dd>${esc(o.cardBrand || 'Card')} ending ${esc(o.cardLast4)}</dd></div>` : ''}<div><dt>Date</dt><dd>${esc(dateTime(o.paidAt || o.createdAt))}</dd></div></dl>
    <div class="ok-acts">${k === 'ok' ? `<button class="btn btn-primary btn-lg" id="dl">${icon('download')}Download ZIP</button><a class="btn btn-lg" href="/dashboard/library">Open my library</a><a class="btn btn-ghost btn-lg" href="/dashboard/invoice/${encodeURIComponent(o.number)}">View invoice</a>` : k === 'fail' ? `<a class="btn btn-primary btn-lg" href="/checkout/${encodeURIComponent(o.assetSlug)}">Try again</a><a class="btn btn-lg" href="/explore">Keep browsing</a>` : k === 'wait' ? '' : `<a class="btn btn-primary btn-lg" href="/explore">Keep browsing</a>`}</div>
  </section>`;
  $('#dl')?.addEventListener('click', async (e) => {
    const b = e.currentTarget; b.setAttribute('aria-busy', 'true');
    try { const r = await api.get(`/api/assets/${encodeURIComponent(o.assetSlug)}/download-url`); const u = new URL(r.url, location.origin); location.href = u.pathname.startsWith('/storage/signed/') ? u.pathname : u.href; toast('Your download is starting'); }
    catch (err) { toast(err.message, 'bad'); } finally { b.removeAttribute('aria-busy'); }
  });
}
load();

}
