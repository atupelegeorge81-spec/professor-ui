// DOM + formatting helpers.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const on = (root, ev, sel, fn) => root.addEventListener(ev, (e) => { const t = e.target.closest(sel); if (t && root.contains(t)) fn(e, t); });
export const cfg = (() => { try { return JSON.parse(document.getElementById('pui-config').textContent); } catch { return { currency: 'TZS', minorUnits: 0, storeName: 'Professor UI' }; } })();
// Keep the same object reference for modules already loaded by the soft router.
export function updateConfig(next) {
  if (!next || typeof next !== 'object') return;
  for (const key of Object.keys(cfg)) delete cfg[key];
  Object.assign(cfg, next);
}

const nf = new Intl.NumberFormat('en-US');
export function money(amount, currency = cfg.currency) {
  const m = cfg.minorUnits || 0; const v = Number(amount || 0) / 10 ** m;
  return `${currency} ${m ? v.toFixed(m).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : nf.format(v)}`;
}
export const num = (n) => nf.format(Number(n || 0));
export const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}k` : String(n));
export const date = (iso, o = { day: 'numeric', month: 'short', year: 'numeric' }) => (iso ? new Date(iso).toLocaleDateString('en-GB', o) : '');
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
export function ago(iso) {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  const u = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [n, name] of u) if (s >= n) { const v = Math.floor(s / n); return `${v} ${name}${v > 1 ? 's' : ''} ago`; }
  return 'just now';
}
export const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
export const bytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const catLabel = (id) => ((cfg.categories || []).find((c) => c.id === id) || {}).label || id;
export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const params = () => Object.fromEntries(new URLSearchParams(location.search));
export function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.innerHTML; btn.setAttribute('aria-busy', 'true'); btn.innerHTML = `<span class="spin"></span>${label ? esc(label) : ''}`; }
  else { btn.removeAttribute('aria-busy'); if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}
export const safeNext = (n) => (/^\/[^/\\]/.test(n || '') ? n : '/dashboard');
