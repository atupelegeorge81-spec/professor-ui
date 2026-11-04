import { boot as pageBoot } from '../lib/boot.js?v=20261104-googlecancel1';
import { $ as page$, $$ as page$$ } from '../lib/dom.js?v=20261104-googlecancel1';
import { emptyState, errorState, skeletonCards, skeletonRows } from '../lib/ui.js?v=20261104-googlecancel1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const $$ = (selector, root = scope.root) => page$$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });

boot();
$('#empty').innerHTML = `<div class="grid grid-2">${emptyState({ title: 'Your library is empty', body: 'Free items are added instantly. Paid items appear here after payment.', action: '<a class="btn btn-primary" href="/explore">Browse the library</a>' })}${emptyState({ title: 'Nothing matches that search', body: 'Try a shorter word or clear the filters.', mood: 'oh', action: '<a class="btn" href="/explore">Clear filters</a>' })}</div>`;
$('#loading').innerHTML = `<div class="grid grid-4">${skeletonCards(4)}</div><div style="margin-top:32px" class="panel">${skeletonRows(4)}</div>`;
$('#error').innerHTML = `<div class="grid grid-2">${errorState({ body: 'The server did not answer. Check your connection and try again.' })}${emptyState({ title: 'This item is not available', body: 'It may have been renamed or taken down.', mood: 'sad', action: '<a class="btn btn-primary" href="/explore">Browse the library</a>' })}</div>`;
const show = () => { const s = location.hash.replace('#', ''); $$('.st-block').forEach((b) => { b.hidden = !!s && b.id !== s; }); $$('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.s === s || (!s && false)))); };
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { location.hash = b.dataset.s; } });
window.addEventListener('hashchange', show, { signal: scope.signal }); show();

}
