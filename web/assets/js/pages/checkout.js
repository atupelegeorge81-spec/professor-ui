import { boot as pageBoot, getUser } from '../lib/boot.js?v=20261104-support1';
import { api as pageApi } from '../lib/api.js?v=20261104-support1';
import { $ as page$, esc, money, cfg, catLabel, setBusy } from '../lib/dom.js?v=20261104-support1';
import { icon } from '../lib/icons.js?v=20261104-support1';
import { previewHTML } from '../lib/preview.js?v=20261104-support1';
import { emptyState, errorState } from '../lib/ui.js?v=20261104-support1';
import { showError, fieldError } from '../lib/auth-ui.js?v=20261104-support1';
import { fx as pageFx } from '../lib/boot.js?v=20261104-support1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const fx = (root = scope.root) => { if (!scope.signal.aborted) pageFx(root); };
  const api = pageApi.withScope(scope);


boot({ requireUser: true });
const slug = decodeURIComponent(location.pathname.split('/')[2] || '');
const root = $('#co-root'); let me = null;

const luhn = (n) => { let s = 0, d = false; for (let i = n.length - 1; i >= 0; i--) { let x = +n[i]; if (d) { x *= 2; if (x > 9) x -= 9; } s += x; d = !d; } return s % 10 === 0; };
const brand = (n) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : '');

async function start() {
  const user = await getUser(); me = user;
  if (scope.signal.aborted) return;
  if (!user) return scope.go(`/login?next=${encodeURIComponent(location.pathname)}`);
  if (!user.emailVerified) return scope.go(`/verify-email?email=${encodeURIComponent(user.email)}&next=${encodeURIComponent(location.pathname)}`);
  let D, co;
  try {
    D = await api.get(`/api/assets/${encodeURIComponent(slug)}`);
    if (D.access.owned) return scope.go(`/asset/${encodeURIComponent(slug)}`, { replace: true });
    if (D.asset.isFree) return scope.go(`/asset/${encodeURIComponent(slug)}`, { replace: true });
    co = await api.post('/api/checkout', { slug });
  } catch (e) {
    root.innerHTML = `<div style="margin:72px 0">${e.status === 404 ? emptyState({ title: 'This item is not available', body: 'It may have been renamed or taken down.', mood: 'sad', action: '<a class="btn btn-primary" href="/explore">Browse the library</a>' }) : errorState({ body: e.message })}</div>`;
    root.querySelector('[data-retry]')?.addEventListener('click', () => scope.go(location.href, { replace: true }));
    return;
  }
  scope.title(`Checkout · ${D.asset.title} · ${cfg.storeName}`);
  render(D, co);
}

function render(D, co) {
  const a = D.asset, o = co.order;
  root.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/asset/${esc(a.slug)}">${icon('arrow', 'flip')}Back to item</a></nav>
    <h1 class="h-page">Checkout</h1>
    <div class="co-grid">
      <form class="card co-form" id="pay" novalidate>
        <h2 class="h-sec">Payment details</h2>
        ${cfg.paymentTest ? `<div class="banner"><span><b style="color:var(--text)">Test mode.</b> No real money moves. Use <button type="button" class="linklike mono" id="fill">4242 4242 4242 4242</button>, any future date and any 3 digits. The number 4000 0000 0000 0002 is declined on purpose.</span></div>` : ''}
        <div class="field"><label for="cn">Card number</label><div class="inwrap"><input class="input" id="cn" inputmode="numeric" autocomplete="cc-number" placeholder="1234 1234 1234 1234" maxlength="23"><span class="cc-brand" id="brand" aria-hidden="true"></span></div></div>
        <div class="field"><label for="nm">Name on card</label><input class="input" id="nm" autocomplete="cc-name" value="${esc(getUserName())}"></div>
        <div class="two">
          <div class="field"><label for="ex">Expiry</label><input class="input" id="ex" inputmode="numeric" autocomplete="cc-exp" placeholder="MM / YY" maxlength="7"></div>
          <div class="field"><label for="cv">CVC</label><input class="input" id="cv" inputmode="numeric" autocomplete="cc-csc" placeholder="123" maxlength="4"></div>
        </div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">Pay ${esc(money(o.amount))}</button>
        <p class="small muted center row" style="justify-content:center;gap:8px">${icon('lock')}${cfg.paymentTest ? 'Test card details are validated by the test checkout. Do not use a real card.' : 'Card details go straight to the payment provider. We never store them.'}</p>
      </form>
      <aside class="card co-sum" aria-label="Order summary">
        <div class="co-pv">${previewHTML(a, { ratio: '16/10' })}</div>
        <div><h2 class="h-card">${esc(a.title)}</h2><p class="small muted" style="margin-top:4px">${esc(catLabel(a.category))} · by ${esc(a.author || cfg.storeName)}</p></div>
        <dl class="kv">
          <div><dt>Licence</dt><dd>${esc(D.license ? D.license.label : 'Standard')}</dd></div>
          <div><dt>Delivery</dt><dd>Instant ZIP download</dd></div>
          <div><dt>Order</dt><dd class="mono">${esc(o.number)}</dd></div>
        </dl>
        <div class="co-total"><span>Total</span><b>${esc(money(o.amount))}</b></div>
        <ul class="list-check small"><li>${icon('check')}<span>Download again from your library</span></li><li>${icon('check')}<span>Receipt available in Purchases</span></li></ul>
      </aside>
    </div>`;
  fx(root);
  const f = $('#pay'), cn = $('#cn'), ex = $('#ex'), cv = $('#cv'), nm = $('#nm');
  cn.addEventListener('input', () => { const d = cn.value.replace(/\D/g, '').slice(0, 19); cn.value = d.replace(/(.{4})/g, '$1 ').trim(); $('#brand').textContent = brand(d); });
  ex.addEventListener('input', () => { let d = ex.value.replace(/\D/g, '').slice(0, 4); if (d.length >= 3) d = `${d.slice(0, 2)} / ${d.slice(2)}`; ex.value = d; });
  cv.addEventListener('input', () => { cv.value = cv.value.replace(/\D/g, '').slice(0, 4); });
  $('#fill')?.addEventListener('click', () => { cn.value = '4242 4242 4242 4242'; $('#brand').textContent = 'Visa'; const y = String((new Date().getFullYear() + 3) % 100).padStart(2, '0'); ex.value = `12 / ${y}`; cv.value = '123'; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); showError(f, '');
    const digits = cn.value.replace(/\D/g, ''); let bad = false;
    if (digits.length < 13 || !luhn(digits)) { fieldError(cn, 'That card number does not look right.'); bad = true; } else fieldError(cn, '');
    if (nm.value.trim().length < 2) { fieldError(nm, 'Type the name on the card.'); bad = true; } else fieldError(nm, '');
    const m = ex.value.match(/^(\d{2}) \/ (\d{2})$/); const mm = m ? +m[1] : 0; const yy = m ? 2000 + +m[2] : 0; const now = new Date();
    if (!m || mm < 1 || mm > 12 || yy < now.getFullYear() || (yy === now.getFullYear() && mm < now.getMonth() + 1)) { fieldError(ex, 'Use a future date.'); bad = true; } else fieldError(ex, '');
    if (cv.value.length < 3) { fieldError(cv, '3 or 4 digits.'); bad = true; } else fieldError(cv, '');
    if (bad) return;
    const btn = f.querySelector('[type=submit]'); setBusy(btn, true, 'Processing payment');
    try {
      const r = await api.post(`/api/checkout/${encodeURIComponent(o.number)}/pay`, { card: { number: digits, name: nm.value.trim(), exp: ex.value.replace(/\D/g, ''), cvc: cv.value } });
      if (r.ok) scope.go(`/success/${encodeURIComponent(o.number)}`);
    } catch (err) {
      setBusy(btn, false);
      showError(f, err.status === 402 ? `${(err.body && err.body.reason) || err.message} No money was taken. Try another card.` : err.message);
    }
  });
}
function getUserName() { return me ? me.name : ''; }
start();

}
