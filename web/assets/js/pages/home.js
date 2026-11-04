import { boot as pageBoot, fx as pageFx } from '../lib/boot.js?v=20261104-googlecancel1';
import { api as pageApi } from '../lib/api.js?v=20261104-googlecancel1';
import { $ as page$, esc, num, cfg } from '../lib/dom.js?v=20261104-googlecancel1';
import { icon } from '../lib/icons.js?v=20261104-googlecancel1';
import { mascot } from '../lib/mascot.js?v=20261104-googlecancel1';
import { previewHTML } from '../lib/preview.js?v=20261104-googlecancel1';
import { assetCard, categoryCard } from '../lib/cards.js?v=20261104-googlecancel1';
import { skeletonCards, errorState } from '../lib/ui.js?v=20261104-googlecancel1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });
  const fx = (root = scope.root) => { if (!scope.signal.aborted) pageFx(root); };
  const api = pageApi.withScope(scope);


boot();
$('#hero-mascot').innerHTML = mascot({ size: 104 });
$('#cta-mascot').innerHTML = mascot({ size: 96 });
$('#popular').innerHTML = skeletonCards(4);

async function load() {
  try {
    const [facets, all, popular] = await Promise.all([api.get('/api/assets/facets'), api.get('/api/assets?limit=48&sort=popular'), api.get('/api/assets?limit=8&sort=popular')]);
    const items = all.items;
    const hero = items.find((a) => a.previewUrl && !a.isFree) || items[0];

    // hero: big live preview inside a frame
    if (hero) $('#hero-frame').innerHTML = `<div class="frame-bar"><i></i><i></i><i></i><span>${esc(hero.title)}</span></div>${previewHTML(hero, { live: false, ratio: '16/10' })}`;
    $('#hero-stats').innerHTML = `<div><dt>Projects</dt><dd data-count="${facets.total}">0</dd></div><div><dt>Free to start</dt><dd data-count="${facets.freeCount}">0</dd></div><div><dt>Copies owned</dt><dd data-count="${all.items.reduce((a, x) => a + x.owners, 0)}">0</dd></div>`;

    // categories: 3 + 2 layout, each with a sample live preview
    const by = {}; items.forEach((a) => { (by[a.category] = by[a.category] || []).push(a); });
    $('#cat-grid').innerHTML = facets.categories.map((c, i) => `<div class="cc cc-${i}">${categoryCard(c, (by[c.id] || []).find((a) => a.previewUrl))}</div>`).join('');

    $('#popular').innerHTML = popular.items.length ? popular.items.slice(0, 8).map((a) => assetCard(a)).join('') : '';

    // "how" viewer: real locked snippet of a paid item
    const demo = items.find((a) => !a.isFree) || items[0];
    if (demo) {
      const v = await api.get(`/api/assets/${demo.slug}/code`).catch(() => null);
      if (v) {
        const lines = (v.snippet ? v.snippet.content : (v.file ? v.file.content : '')).split('\n').slice(0, 12);
        $('#how-viewer').innerHTML = `<div class="viewer"><div class="files">${v.files.slice(0, 8).map((f, i) => `<button type="button" ${i === 0 ? 'aria-current="true"' : ''} tabindex="-1">${esc(f.path)}</button>`).join('')}</div>
          <div class="${v.locked ? 'locked' : ''}"><pre><code>${esc(lines.join('\n'))}\n${'\n'.repeat(0)}${esc('// …')}</code></pre></div>
          <div class="lock-cta"><div><b>${esc(demo.title)}</b><div class="small muted">${v.files.length} files in the download</div></div><a class="btn btn-primary btn-sm" href="/asset/${esc(demo.slug)}">Open this item</a></div></div>`;
        $('#b-files').innerHTML = v.files.slice(0, 5).map((f) => `<li>${icon('code')}<span class="mono">${esc(f.path)}</span></li>`).join('');
      }
    }
    // bento art: tiny live preview
    const small = items.find((a) => a.previewUrl && a.id !== (hero && hero.id)) || hero;
    if (small) $('#b-art-a').innerHTML = previewHTML(small, { ratio: '16/9' });
    $('#b-license').innerHTML = (facets.licenses || []).map((l) => `<li>${icon('check')}<span><b style="color:var(--text)">${esc(l.label)}</b><br>${esc(l.blurb)}</span></li>`).join('');
    const fc = $('#free-count'); fc.dataset.count = facets.freeCount; fc.removeAttribute('data-counted');
    fx();
  } catch (e) {
    $('#popular').innerHTML = `<div style="grid-column:1/-1">${errorState()}</div>`;
    $('#popular').addEventListener('click', (ev) => { if (ev.target.closest('[data-retry]')) { $('#popular').innerHTML = skeletonCards(4); load(); } });
  }
}
load();

}
