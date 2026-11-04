import { boot as pageBoot } from '../lib/boot.js?v=20261104-googlecancel1';
import { api as pageApi } from '../lib/api.js?v=20261104-googlecancel1';
import { $ as page$, setBusy, esc, cfg } from '../lib/dom.js?v=20261104-googlecancel1';
import { head, showError, fieldError, emailOk, codeInput, countdown, sidePanel } from '../lib/auth-ui.js?v=20261104-googlecancel1';
import { toast as pageToast } from '../lib/ui.js?v=20261104-googlecancel1';
import { firebaseEnabled, sendReset, missingFirebaseUser, firebaseError } from '../lib/firebase-flow.js?v=20261104-googlecancel1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const api = pageApi.withScope(scope);
  const toast = (...args) => { if (!scope.signal.aborted) pageToast(...args); };


boot(); sidePanel($('#side'));
head($('#head'), { title: 'Forgot your password?', sub: firebaseEnabled() ? 'Type your email and we will send a secure reset link.' : 'Type your email and we will send a 6 digit code.' });
const f1 = $('#f1'), f2 = $('#f2'); let email = ''; let code;
if (firebaseEnabled()) f1.querySelector('[type=submit]').textContent = 'Send reset link';
f1.addEventListener('submit', async (e) => {
  e.preventDefault(); showError(f1, ''); const inp = $('#email');
  if (!emailOk(inp.value.trim())) { fieldError(inp, 'That email does not look right.'); return; } fieldError(inp, '');
  const btn = f1.querySelector('[type=submit]'); setBusy(btn, true, 'Sending');
  try {
    email = inp.value.trim();
    if (firebaseEnabled()) {
      try {
        await sendReset(email);
        head($('#head'), { title: 'Check your email', sub: `If <b style="color:var(--text)">${esc(email)}</b> has an account, we sent a secure password reset link.` });
        const ok = document.createElement('div'); ok.className = 'form-ok'; ok.textContent = 'Open the reset link in your email, choose a new password, then come back and log in.';
        f1.replaceChildren(ok); return;
      } catch (err) { if (!missingFirebaseUser(err)) throw err; }
    }
    const r = await api.post('/api/auth/forgot', { email });
    head($('#head'), { title: 'Check your email', sub: `If <b style="color:var(--text)">${esc(email)}</b> has an account, we sent a 6 digit code. It works for 10 minutes.` });
    f1.hidden = true; f2.hidden = false; if (cfg.devMailbox) $('#dev-note').hidden = false;
    code = codeInput($('#code'), () => f2.requestSubmit()); code.focus(); countdown($('#resend'), r.cooldown || 60);
  } catch (err) { setBusy(btn, false); showError(f1, firebaseError(err)); }
});
f2.addEventListener('submit', async (e) => {
  e.preventDefault(); showError(f2, ''); code.mark(false); const v = code.value();
  if (v.length !== 6) { showError(f2, 'Type all 6 digits.'); return; }
  const btn = f2.querySelector('[type=submit]'); setBusy(btn, true, 'Checking');
  try { const r = await api.post('/api/auth/forgot/verify', { email, code: v }); scope.go(`/reset-password?token=${encodeURIComponent(r.resetToken)}`); }
  catch (err) { setBusy(btn, false); code.mark(true); showError(f2, err.message); }
});
$('#resend').addEventListener('click', async () => {
  const b = $('#resend'); b.disabled = true;
  try { const r = await api.post('/api/auth/forgot', { email }); toast('If that account exists, a new code is on its way'); countdown(b, r.cooldown || 60); code.clear(); }
  catch (err) { if (err.code === 'resend_cooldown') countdown(b, (err.extra && err.extra.retryAfter) || 30); else { b.disabled = false; showError(f2, err.message); } }
});

}
