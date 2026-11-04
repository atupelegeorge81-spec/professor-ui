// Asset card + category card markup.
import { esc, money, compact } from './dom.js?v=20261104-googlecancel1';
import { icon } from './icons.js?v=20261104-googlecancel1';
import { previewHTML } from './preview.js?v=20261104-googlecancel1';
import { stars } from './ui.js?v=20261104-googlecancel1';

export const ACC = { portfolios: 'violet', websites: 'blue', dashboards: 'teal', 'ui-components': 'amber', 'buttons-animations': 'lime' };

export function assetCard(a, { saved = false, owned = false, showSave = true } = {}) {
  const price = a.isFree ? '<span class="price free">Free</span>' : `<span class="price">${esc(money(a.price))}</span>`;
  return `<article class="acard acc-${esc(a.accent)} reveal" data-tilt>
    <a href="/asset/${esc(a.slug)}" class="stretch" aria-label="${esc(a.title)}">
      ${previewHTML(a)}
      <div class="meta">
        <div class="top"><h3>${esc(a.title)}</h3>${owned ? '<span class="pill pill-good">Owned</span>' : price}</div>
        <p class="sub">${esc(a.summary)}</p>
        <div class="foot">${stars(a.ratingAvg, a.ratingCount)}<span>${compact(a.owners)} ${a.owners === 1 ? 'member' : 'members'}</span></div>
      </div>
    </a>
    ${showSave ? `<button class="save" type="button" data-save="${esc(a.slug)}" aria-pressed="${saved}" aria-label="${saved ? 'Remove from saved' : 'Save for later'}">${icon('bookmark')}</button>` : ''}
  </article>`;
}

export function categoryCard(c, sample) {
  const acc = ACC[c.id] || 'violet';
  return `<a class="ccard acc-${acc} reveal" href="/c/${esc(c.id)}">
    <div class="art">${sample ? previewHTML(sample, { ratio: '16/9' }) : ''}</div>
    <div class="txt"><span class="count">${c.count} ${c.count === 1 ? 'item' : 'items'}</span><h3>${esc(c.label)}</h3><p>${esc(c.blurb)}</p></div>
  </a>`;
}
