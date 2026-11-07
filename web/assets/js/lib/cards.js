// Asset card + category card markup.
import { esc, money, compact } from './dom.js?v=20261107-cards1';
import { icon } from './icons.js?v=20261107-cards1';
import { previewHTML } from './preview.js?v=20261107-cards1';
import { stars } from './ui.js?v=20261107-cards1';

export const ACC = { portfolios: 'violet', websites: 'blue', dashboards: 'teal', 'ui-components': 'amber', 'buttons-animations': 'lime' };

export function assetCard(a, { saved = false, owned = false, showSave = true, admin = false } = {}) {
  const price = a.isFree ? '<span class="price free">Free</span>' : `<span class="price">${esc(money(a.price))}</span>`;
  return `<article class="acard acc-${esc(a.accent)} reveal" data-tilt>
    <a href="/asset/${esc(a.slug)}" class="stretch" aria-label="${esc(a.title)}">
      ${previewHTML(a)}
      <div class="meta">
        <div class="top"><h3>${esc(a.title)}</h3>${admin ? `<span class="pill ${a.status === 'draft' ? 'pill-warn' : 'pill-good'}">${a.status === 'draft' ? 'Draft' : 'Live'}</span>` : owned ? '<span class="pill pill-good">Owned</span>' : price}</div>
        <p class="sub">${esc(a.summary)}</p>
        <div class="foot">${stars(a.ratingAvg, a.ratingCount)}<span>${compact(a.owners)} ${a.owners === 1 ? 'member' : 'members'}</span></div>
      </div>
    </a>
    ${admin && a.id ? `<a class="save edit" href="/admin/assets/${esc(a.id)}/edit" aria-label="Edit ${esc(a.title)}">${icon('edit')}<span>Edit</span></a>` : showSave && !admin ? `<button class="save" type="button" data-save="${esc(a.slug)}" aria-pressed="${saved}" aria-label="${saved ? 'Remove from saved' : 'Save for later'}">${icon('bookmark')}</button>` : ''}
  </article>`;
}

export function categoryCard(c, sample) {
  const acc = ACC[c.id] || 'violet';
  return `<a class="ccard acc-${acc} reveal" href="/c/${esc(c.id)}">
    <div class="art">${sample ? previewHTML(sample, { ratio: '16/9' }) : ''}</div>
    <div class="txt"><span class="count">${c.count} ${c.count === 1 ? 'item' : 'items'}</span><h3>${esc(c.label)}</h3><p>${esc(c.blurb)}</p></div>
  </a>`;
}
