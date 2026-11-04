// Shared bits for the sign up / log in / verify / reset pages.
import { $, $$, esc, cfg, setBusy } from './dom.js?v=20261104-googlecancel1';
import { api } from './api.js?v=20261104-googlecancel1';
import { googleG, icon } from './icons.js?v=20261104-googlecancel1';
import { mascot } from './mascot.js?v=20261104-googlecancel1';
import { previewHTML } from './preview.js?v=20261104-googlecancel1';
import { fx } from './boot.js?v=20261104-googlecancel1';
import { navigate } from './navigate.js?v=20261104-googlecancel1';
import { scrollBehavior } from './motion.js?v=20261104-googlecancel1';
import { signInGoogle, firebaseError } from './firebase-flow.js?v=20261104-googlecancel1';

export function head(el, { title, sub, mood = 'happy' }) {
  el.innerHTML = `<div class="auth-mascot">${mascot({ size: 72, mood })}</div><h1 class="h-auth">${esc(title)}</h1><p class="auth-sub">${sub}</p>`;
}
export function demoButton(slot) {
  if (!cfg.demo) { slot.hidden = true; return; }
  slot.innerHTML = `<button type="button" class="btn btn-primary btn-block btn-lg" id="enter-demo">Explore demo account</button>
    <p class="small muted center" style="margin-top:10px">No password needed · read-only · not Google sign-in</p>
    <p class="err center" role="alert" hidden></p>`;
  const button = slot.querySelector('button'); const error = slot.querySelector('[role=alert]');
  button.addEventListener('click', async () => {
    setBusy(button, true, 'Opening demo'); error.hidden = true;
    try { await api.post('/api/auth/demo'); if (button.isConnected) navigate('/dashboard'); }
    catch (e) { if (button.isConnected) { setBusy(button, false); error.textContent = e.message; error.hidden = false; } }
  });
}
export function googleButton(slot, next = '/dashboard') {
  if (cfg.firebase && cfg.firebase.enabled) {
    slot.innerHTML = `<button type="button" class="btn btn-block btn-lg gbtn">${googleG}Continue with Google</button><p class="err center" role="alert" hidden></p>`;
    const button = slot.querySelector('button'); const error = slot.querySelector('[role=alert]');
    let attempt = 0;
    button.addEventListener('click', async () => {
      if (button.getAttribute('aria-busy') === 'true') return;
      const id = ++attempt;
      let cancelled = false;
      const current = () => id === attempt && button.isConnected;
      const connect = () => {
        if (!current()) return;
        cancelled = false;
        setBusy(button, true, 'Connecting to Google');
        error.hidden = true;
      };
      const cancel = () => {
        if (!current()) return;
        cancelled = true;
        setBusy(button, false);
        error.hidden = true;
      };
      connect();
      try {
        const out = await signInGoogle(next, api, { onCancel: cancel, onRecover: connect, isCurrent: current });
        if (out.redirect || !current()) return;
        if (out.needsVerification) navigate(`/verify-email?${new URLSearchParams({ firebase: '1', email: out.email || '', next })}`);
        else navigate(out.next || next);
      } catch (e) {
        if (!current()) return;
        setBusy(button, false);
        // Cancellation was already reflected in the button; do not show a
        // delayed error or overwrite a newer attempt five seconds later.
        if (cancelled && ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e && e.code)) return;
        error.textContent = firebaseError(e); error.hidden = false;
      }
    });
  } else if (cfg.google) slot.innerHTML = `<a class="btn btn-block btn-lg gbtn" href="/api/auth/google?next=${encodeURIComponent(next)}">${googleG}Continue with Google</a>`;
  else slot.innerHTML = `<button type="button" class="btn btn-block btn-lg gbtn" disabled>${googleG}Continue with Google</button><p class="small muted center" style="margin-top:8px">Google sign-in is not configured yet.</p>`;
}
export function showError(form, message) {
  let e = form.querySelector('.form-error');
  if (!message) { if (e) e.remove(); return; }
  if (!e) { e = document.createElement('div'); e.className = 'form-error'; e.setAttribute('role', 'alert'); form.prepend(e); }
  e.textContent = message; e.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
}
export function fieldError(input, message) {
  const f = input.closest('.field'); let e = f.querySelector('.err');
  if (!e) { e = document.createElement('div'); e.className = 'err'; e.setAttribute('role', 'alert'); f.appendChild(e); }
  e.textContent = message || ''; if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
}
export const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

/** Six boxes, paste-friendly. Returns { value, clear, focus }. */
export function codeInput(el, onComplete) {
  el.innerHTML = Array.from({ length: 6 }, (_, i) => `<input inputmode="numeric" autocomplete="${i === 0 ? 'one-time-code' : 'off'}" maxlength="1" aria-label="Digit ${i + 1}" pattern="[0-9]*">`).join('');
  const ins = $$('input', el);
  const val = () => ins.map((i) => i.value).join('');
  const done = () => { if (val().length === 6 && onComplete) onComplete(val()); };
  ins.forEach((inp, i) => {
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(-1); if (inp.value && ins[i + 1]) ins[i + 1].focus(); done(); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !inp.value && ins[i - 1]) { ins[i - 1].focus(); ins[i - 1].value = ''; } if (e.key === 'ArrowLeft' && ins[i - 1]) ins[i - 1].focus(); if (e.key === 'ArrowRight' && ins[i + 1]) ins[i + 1].focus(); });
    inp.addEventListener('paste', (e) => { const t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (!t) return; e.preventDefault(); t.split('').forEach((c, k) => { ins[k].value = c; }); ins[Math.min(t.length, 5)].focus(); done(); });
    inp.addEventListener('focus', () => inp.select());
  });
  return { value: val, clear() { ins.forEach((i) => { i.value = ''; }); ins[0].focus(); }, focus() { ins[0].focus(); }, mark(bad) { ins.forEach((i) => (bad ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'))); } };
}
export function countdown(btn, seconds, label = 'Send a new code') {
  let s = Math.max(0, Math.round(seconds)); btn.disabled = s > 0;
  const tick = () => { if (!btn.isConnected) return; if (s <= 0) { btn.disabled = false; btn.textContent = label; return; } btn.textContent = `${label} in ${s}s`; s--; setTimeout(tick, 1000); };
  tick();
}
export async function sidePanel(el) {
  el.innerHTML = `<div class="side-card"><div class="side-pv" id="side-pv"></div><h2>Preview it, then own it</h2><ul class="list-check"><li>${icon('check')}<span>Every project has a live preview you can click through</span></li><li>${icon('check')}<span>Download clean, readable source with a license</span></li><li>${icon('check')}<span>Free items need only a free account</span></li></ul></div>`;
  try {
    const r = await api.get('/api/assets?limit=12&sort=popular'); const a = r.items.find((x) => x.previewUrl && ['violet', 'blue'].includes(x.accent)) || r.items.find((x) => x.previewUrl);
    if (a && el.isConnected) { const slot = $('#side-pv', el); if (slot) { slot.innerHTML = `<div class="frame-bar"><i></i><i></i><i></i><span>${esc(a.title)}</span></div>${previewHTML(a, { ratio: '16/10' })}`; fx(el); } }
  } catch { /* the panel still reads fine without the preview */ }
}
