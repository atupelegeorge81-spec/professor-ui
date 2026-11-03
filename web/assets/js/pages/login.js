import { boot as pageBoot } from '../lib/boot.js?v=20261104-googlefix2';
import { api as pageApi } from '../lib/api.js?v=20261104-googlefix2';
import { $ as page$, params, setBusy, safeNext } from '../lib/dom.js?v=20261104-googlefix2';
import { head, demoButton, googleButton, showError, fieldError, emailOk, sidePanel } from '../lib/auth-ui.js?v=20261104-googlefix2';
import { signInEmail, completeGoogleRedirect, firebaseEnabled, firebaseError, missingFirebaseUser } from '../lib/firebase-flow.js?v=20261104-googlefix2';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const api = pageApi.withScope(scope);


(async () => { const u = await boot(); if (u) scope.go(safeNext(params().next), { replace: true }); })();
const p = params(); const next = safeNext(p.next);
head($('#head'), /^\/admin(?:\/|$)/.test(next)
  ? { title: 'Admin sign in', sub: 'Use your administrator email and password to open the admin dashboard.' }
  : { title: 'Welcome back', sub: 'Log in to open your library and downloads.' });
demoButton($('#demo-slot')); googleButton($('#google-slot'), next); sidePanel($('#side'));
$('#to-signup').href = `/signup?next=${encodeURIComponent(next)}`;
if (p.error) showError($('#f'), p.error);
if (p.reset) { const d = document.createElement('div'); d.className = 'form-ok'; d.textContent = 'Your password was changed. Log in with the new one.'; $('#f').prepend(d); }
if (firebaseEnabled()) completeGoogleRedirect(api).then((out) => {
  if (!out) return;
  if (out.needsVerification) scope.go(`/verify-email?${new URLSearchParams({ firebase: '1', email: out.email || '', next: out.next })}`, { replace: true });
  else scope.go(out.next, { replace: true });
}).catch((err) => showError($('#f'), firebaseError(err)));
$('#f').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target; showError(f, '');
  const email = $('#email'), pw = $('#pw'); let bad = false;
  if (!emailOk(email.value.trim())) { fieldError(email, 'That email does not look right.'); bad = true; } else fieldError(email, '');
  if (!pw.value) { fieldError(pw, 'Type your password.'); bad = true; } else fieldError(pw, '');
  if (bad) return;
  const btn = f.querySelector('[type=submit]'); setBusy(btn, true, 'Logging in');
  try {
    if (firebaseEnabled()) {
      try {
        const r = await signInEmail({ email: email.value.trim(), password: pw.value }, api);
        if (r.needsVerification) { scope.go(`/verify-email?${new URLSearchParams({ firebase: '1', email: r.email || email.value.trim(), next })}`); return; }
        scope.go(next); return;
      } catch (err) {
        // Existing Professor UI accounts may predate Firebase. Keep their
        // original password login instead of forcing a duplicate registration.
        if (!missingFirebaseUser(err)) throw err;
      }
    }
    const r = await api.post('/api/auth/login', { email: email.value.trim(), password: pw.value });
    if (r.needsVerification) { await api.post('/api/auth/resend-code', { email: email.value.trim() }).catch(() => {}); scope.go(`/verify-email?${new URLSearchParams({ email: email.value.trim(), next, cd: '60' })}`); return; }
    scope.go(next);
  } catch (err) { setBusy(btn, false); showError(f, err.status === 429 ? 'Too many tries. Wait a few minutes and try again.' : firebaseError(err)); }
});

}
