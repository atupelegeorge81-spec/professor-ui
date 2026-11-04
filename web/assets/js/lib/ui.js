// Toasts, confirm dialog, empty / error / loading states.
import { esc } from './dom.js?v=20261104-googlecancel1';
import { icon } from './icons.js?v=20261104-googlecancel1';
import { mascot } from './mascot.js?v=20261104-googlecancel1';
import { motionAllowed, retireDialog } from './motion.js?v=20261104-googlecancel1';

let box;
export function toast(msg, kind = '') {
  if (!box || !box.isConnected) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = `toast ${kind}`; t.textContent = msg; box.appendChild(t);
  setTimeout(() => { t.classList.add('is-leaving'); setTimeout(() => t.remove(), motionAllowed() ? 220 : 0); }, kind === 'bad' ? 6000 : 3600);
}
export function confirmDialog({ title, body, ok = 'Confirm', danger = false, signal }) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    const d = document.createElement('dialog'); d.className = 'modal';
    d.innerHTML = `<form method="dialog" class="in"><h3>${esc(title)}</h3><p>${esc(body || '')}</p><div class="acts"><button class="btn btn-ghost" value="no">Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" value="yes">${esc(ok)}</button></div></form>`;
    let done = false;
    const finish = (accepted) => { if (done) return; done = true; signal?.removeEventListener('abort', cancel); retireDialog(d); resolve(accepted); };
    const cancel = () => { if (d.open) d.close('no'); finish(false); };
    d.addEventListener('close', () => finish(d.returnValue === 'yes'), { once: true });
    signal?.addEventListener('abort', cancel, { once: true });
    document.body.appendChild(d); d.showModal();
  });
}
export const emptyState = ({ title, body, action, mood = 'happy' }) =>
  `<div class="state">${mascot({ mood, shadow: true })}<h3>${esc(title)}</h3><p>${esc(body || '')}</p>${action || ''}</div>`;
export const errorState = ({ title = 'We could not load this', body = 'Check your connection and try again.', retry = true } = {}) =>
  `<div class="state" role="alert">${mascot({ mood: 'dizzy', shadow: true })}<h3>${esc(title)}</h3><p>${esc(body)}</p>${retry ? `<button class="btn btn-primary" data-retry>Try again</button>` : ''}</div>`;
export const skeletonCards = (n = 8) => Array.from({ length: n }, () => `<div class="skel-card"><div class="skel"></div><div class="skel l" style="width:60%"></div><div class="skel l" style="width:85%;height:12px"></div></div>`).join('');
export const skeletonRows = (n = 5) => Array.from({ length: n }, () => `<div class="skel" style="height:52px;margin-top:12px"></div>`).join('');
export const checkIcon = () => icon('check');
export const stars = (avg, count) => `<span class="stars" aria-label="${avg ? `${avg} out of 5 stars` : 'No ratings yet'}">${icon('star')}${avg ? Number(avg).toFixed(1) : '–'}${count ? `<span class="n">(${count})</span>` : ''}</span>`;
export const statusPill = (s) => {
  const m = { paid: 'good', published: 'good', active: 'good', verified: 'good', pending: 'warn', failed: 'bad', refunded: 'info', draft: 'draft', hidden: 'bad', suspended: 'bad', member: 'draft', admin: 'accent' };
  return `<span class="pill pill-${m[s] || 'draft'}">${esc(s)}</span>`;
};
