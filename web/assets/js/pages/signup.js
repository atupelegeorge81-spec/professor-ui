import { boot as pageBoot } from '../lib/boot.js?v=20261103-mobilefix1';
import { api as pageApi } from '../lib/api.js?v=20261103-mobilefix1';
import { $ as page$, params, setBusy, safeNext, cfg } from '../lib/dom.js?v=20261103-mobilefix1';
import { head, demoButton, googleButton, showError, fieldError, emailOk, sidePanel } from '../lib/auth-ui.js?v=20261103-mobilefix1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const api = pageApi.withScope(scope);


(async () => { const u = await boot(); if (u) scope.go(safeNext(params().next), { replace: true }); })();
const next = safeNext(params().next);
head($('#head'), { title: 'Create your account', sub: 'Free to join. Buy code or grab the free items right away.' });
demoButton($('#demo-slot')); googleButton($('#google-slot'), next); sidePanel($('#side'));
$('#to-login').href = `/login?next=${encodeURIComponent(next)}`;
if (cfg.signupAvailable === false) {
  const notice = document.createElement('p');
  notice.className = 'banner warn'; notice.textContent = 'Sign-up is temporarily unavailable while email delivery is being set up.';
  $('#f').before(notice);
  $('#f').querySelectorAll('input, button').forEach((field) => { field.disabled = true; });
}
$('#f').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target; showError(f, '');
  const name = $('#name'), email = $('#email'), pw = $('#pw');
  let bad = false;
  if (name.value.trim().length < 2) { fieldError(name, 'Please type your name.'); bad = true; } else fieldError(name, '');
  if (!emailOk(email.value.trim())) { fieldError(email, 'That email does not look right.'); bad = true; } else fieldError(email, '');
  if (pw.value.length < 8) { fieldError(pw, 'Use at least 8 characters.'); bad = true; } else fieldError(pw, '');
  if (!$('#terms').checked) { showError(f, 'Please agree to the Terms and Privacy policy to continue.'); bad = true; }
  if (bad) return;
  const btn = f.querySelector('[type=submit]'); setBusy(btn, true, 'Creating account');
  try {
    const r = await api.post('/api/auth/signup', { name: name.value.trim(), email: email.value.trim(), password: pw.value });
    const q = new URLSearchParams({ email: r.email, next, ...(r.emailSent === false ? { sent: '0' } : { cd: String(r.cooldown || 60) }) });
    scope.go(`/verify-email?${q}`);
  } catch (err) {
    setBusy(btn, false);
    if (err.code === 'email_taken') showError(f, 'An account with this email already exists. Try logging in instead.');
    else if (err.code === 'weak_password') fieldError(pw, err.message);
    else showError(f, err.message);
  }
});

}
