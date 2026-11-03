import { boot as pageBoot } from '../lib/boot.js?v=20261103-mobilefix1';
import { api as pageApi } from '../lib/api.js?v=20261103-mobilefix1';
import { $ as page$, params, setBusy, safeNext, cfg, esc } from '../lib/dom.js?v=20261103-mobilefix1';
import { head, showError, codeInput, countdown, sidePanel } from '../lib/auth-ui.js?v=20261103-mobilefix1';
import { toast as pageToast } from '../lib/ui.js?v=20261103-mobilefix1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const api = pageApi.withScope(scope);
  const toast = (...args) => { if (!scope.signal.aborted) pageToast(...args); };


const p = params(); const email = p.email || ''; const next = safeNext(p.next);
boot().then((u) => { if (u && u.emailVerified) scope.go(next, { replace: true }); });
head($('#head'), { title: 'Check your email', sub: email ? `We sent a 6 digit code to <b style="color:var(--text)">${esc(email)}</b>. It works for 10 minutes.` : 'Type the 6 digit code we emailed you.' });
sidePanel($('#side'));
if (cfg.devMailbox) $('#dev-note').hidden = false;
const f = $('#f'); const resend = $('#resend');
let busy = false;
const code = codeInput($('#code'), () => submit());
code.focus();
if (p.sent === '0') { showError(f, 'Your account is created, but the email could not be sent yet. Press "Send a new code".'); resend.disabled = false; } else countdown(resend, Number(p.cd) || 60);
async function submit() {
  if (busy) return; const v = code.value(); showError(f, ''); code.mark(false);
  if (v.length !== 6) { showError(f, 'Type all 6 digits.'); return; }
  if (!email) { showError(f, 'We lost track of your email. Please sign up or log in again.'); return; }
  busy = true; const btn = f.querySelector('[type=submit]'); setBusy(btn, true, 'Checking');
  try { await api.post('/api/auth/verify-email', { email, code: v }); scope.go(next); }
  catch (err) { busy = false; setBusy(btn, false); code.mark(true); showError(f, err.message); if (err.code === 'code_invalid' || err.code === 'code_wrong') code.clear(); }
}
f.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
resend.addEventListener('click', async () => {
  if (!email) return; resend.disabled = true; showError(f, '');
  try { const r = await api.post('/api/auth/resend-code', { email }); toast('A new code is on its way'); countdown(resend, r.cooldown || 60); code.clear(); }
  catch (err) { if (err.code === 'resend_cooldown') countdown(resend, (err.extra && err.extra.retryAfter) || 30); else { resend.disabled = false; showError(f, err.message); } }
});

}
