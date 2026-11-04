import { boot as pageBoot } from '../lib/boot.js?v=20261104-googlecancel1';
import { api as pageApi } from '../lib/api.js?v=20261104-googlecancel1';
import { $ as page$, params, setBusy } from '../lib/dom.js?v=20261104-googlecancel1';
import { head, showError, fieldError, sidePanel } from '../lib/auth-ui.js?v=20261104-googlecancel1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const api = pageApi.withScope(scope);


boot(); sidePanel($('#side'));
const token = params().token || '';
head($('#head'), { title: 'Choose a new password', sub: 'Pick something you have not used before.' });
if (!token) { $('#f').innerHTML = '<div class="form-error">This reset link is missing its code. <a href="/forgot-password" style="text-decoration:underline">Start again</a>.</div>'; }
$('#f').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target; showError(f, '');
  const pw = $('#pw'), pw2 = $('#pw2'); let bad = false;
  if (pw.value.length < 8) { fieldError(pw, 'Use at least 8 characters.'); bad = true; } else fieldError(pw, '');
  if (pw2.value !== pw.value) { fieldError(pw2, 'The two passwords do not match.'); bad = true; } else fieldError(pw2, '');
  if (bad) return;
  const btn = f.querySelector('[type=submit]'); setBusy(btn, true, 'Saving');
  try { await api.post('/api/auth/reset', { token, password: pw.value }); scope.go('/login?reset=1'); }
  catch (err) { setBusy(btn, false); if (err.code === 'weak_password') fieldError(pw, err.message); else showError(f, err.code === 'reset_expired' ? `${err.message} Go back and request a new code.` : err.message); }
});

}
