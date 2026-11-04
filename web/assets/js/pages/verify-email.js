import { boot as pageBoot } from '../lib/boot.js?v=20261104-googlecancel1';
import { api as pageApi } from '../lib/api.js?v=20261104-googlecancel1';
import { $ as page$, params, setBusy, safeNext, cfg, esc } from '../lib/dom.js?v=20261104-googlecancel1';
import { head, showError, codeInput, countdown, sidePanel } from '../lib/auth-ui.js?v=20261104-googlecancel1';
import { toast as pageToast } from '../lib/ui.js?v=20261104-googlecancel1';
import { firebaseEnabled, verifyCurrentEmail, resendVerification, firebaseError } from '../lib/firebase-flow.js?v=20261104-googlecancel1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const api = pageApi.withScope(scope);
  const toast = (...args) => { if (!scope.signal.aborted) pageToast(...args); };

  const p = params(); const email = p.email || ''; const next = safeNext(p.next);
  const useFirebase = p.firebase === '1' && firebaseEnabled();
  boot().then((u) => { if (u && u.emailVerified) scope.go(next, { replace: true }); });
  head($('#head'), useFirebase
    ? { title: 'Confirm your email', sub: email ? `We sent a verification link to <b style="color:var(--text)">${esc(email)}</b>. Open it, then come back here.` : 'Open the verification link we emailed you, then come back here.' }
    : { title: 'Check your email', sub: email ? `We sent a 6 digit code to <b style="color:var(--text)">${esc(email)}</b>. It works for 10 minutes.` : 'Type the 6 digit code we emailed you.' });
  sidePanel($('#side'));

  const f = $('#f'); const resend = $('#resend');
  let busy = false; let code;
  if (useFirebase) {
    $('#code').closest('.field').hidden = true;
    $('#dev-note').hidden = true;
    f.querySelector('[type=submit]').textContent = "I've confirmed my email";
    resend.textContent = 'Resend email';
  } else {
    if (cfg.devMailbox) $('#dev-note').hidden = false;
    code = codeInput($('#code'), () => submit());
    code.focus();
  }
  if (p.sent === '0') {
    showError(f, useFirebase ? 'Your account is created, but the verification email could not be sent yet. Press "Resend email".' : 'Your account is created, but the email could not be sent yet. Press "Send a new code".');
    resend.disabled = false;
  } else countdown(resend, Number(p.cd) || 60, useFirebase ? 'Resend email' : 'Send a new code');

  async function submit() {
    if (busy) return; showError(f, '');
    busy = true; const btn = f.querySelector('[type=submit]'); setBusy(btn, true, 'Checking');
    if (useFirebase) {
      try {
        const out = await verifyCurrentEmail(next, api);
        if (out.needsVerification) { busy = false; setBusy(btn, false); showError(f, 'Your email is not confirmed yet. Open the link in the email first, then try again.'); return; }
        scope.go(next);
      } catch (err) { busy = false; setBusy(btn, false); showError(f, firebaseError(err)); }
      return;
    }
    const v = code.value(); code.mark(false);
    if (v.length !== 6) { busy = false; setBusy(btn, false); showError(f, 'Type all 6 digits.'); return; }
    if (!email) { busy = false; setBusy(btn, false); showError(f, 'We lost track of your email. Please sign up or log in again.'); return; }
    try { await api.post('/api/auth/verify-email', { email, code: v }); scope.go(next); }
    catch (err) { busy = false; setBusy(btn, false); code.mark(true); showError(f, err.message); if (err.code === 'code_invalid' || err.code === 'code_wrong') code.clear(); }
  }
  f.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

  resend.addEventListener('click', async () => {
    if (useFirebase) {
      resend.disabled = true; showError(f, '');
      try { const r = await resendVerification(next); toast('A new verification link is on its way'); countdown(resend, r.cooldown || 60, 'Resend email'); }
      catch (err) { resend.disabled = false; showError(f, firebaseError(err)); }
      return;
    }
    if (!email) return; resend.disabled = true; showError(f, '');
    try { const r = await api.post('/api/auth/resend-code', { email }); toast('A new code is on its way'); countdown(resend, r.cooldown || 60); code.clear(); }
    catch (err) { if (err.code === 'resend_cooldown') countdown(resend, (err.extra && err.extra.retryAfter) || 30); else { resend.disabled = false; showError(f, err.message); } }
  });
}
