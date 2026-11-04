import { boot as pageBoot } from '../lib/boot.js?v=20261104-googlecancel1';
import { api as pageApi } from '../lib/api.js?v=20261104-googlecancel1';
import { $ as page$, esc, ago } from '../lib/dom.js?v=20261104-googlecancel1';
import { emptyState, toast as pageToast, errorState } from '../lib/ui.js?v=20261104-googlecancel1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const api = pageApi.withScope(scope);
  const toast = (...args) => { if (!scope.signal.aborted) pageToast(...args); };


boot(); let msgs = []; let sel = null;
const code = (t) => (/\b(\d{6})\b/.exec(t || '') || [])[1];
function draw() {
  $('#list').innerHTML = msgs.length ? `<ul class="mb-ul">${msgs.map((m) => `<li><button class="mb-item" data-id="${esc(m.id)}" aria-current="${m.id === sel}"><b>${esc(m.subject)}</b><span>To ${esc(m.to)}</span><span>${esc(ago(m.createdAt))}</span></button></li>`).join('')}</ul>` : '<div style="padding:32px 20px"><p class="muted">No emails yet. Sign up or ask for a password reset and the message lands here.</p></div>';
  const m = msgs.find((x) => x.id === sel) || msgs[0];
  if (!m) { $('#view').innerHTML = emptyState({ title: 'Nothing to show', body: 'Emails will appear here as soon as the app sends one.' }); return; }
  const c = code(m.text);
  $('#view').innerHTML = `<h2 style="font-size:22px">${esc(m.subject)}</h2><p class="small muted" style="margin:6px 0 20px">To ${esc(m.to)} · ${esc(ago(m.createdAt))}</p>${c ? `<div class="bigcode"><span id="bc">${esc(c)}</span><button class="btn btn-sm" id="cc">Copy code</button></div>` : ''}<pre class="mb-text">${esc(m.text)}</pre>`;
  $('#cc')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(c); toast('Code copied'); } catch { toast('Select the code and copy it'); } });
}
async function load() {
  try { msgs = (await api.get('/api/dev/mailbox')).messages; draw(); }
  catch (e) { $('#list').innerHTML = errorState({ body: e.message }); $('#list [data-retry]')?.addEventListener('click', load); }
}
$('#list').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) { sel = b.dataset.id; draw(); } });
$('#refresh').addEventListener('click', load);
$('#clear').addEventListener('click', async () => { await api.del('/api/dev/mailbox'); sel = null; load(); toast('Mailbox cleared'); });
load(); const interval = setInterval(() => { if (!document.hidden) load(); }, 4000); scope.onCleanup(() => clearInterval(interval));

}
