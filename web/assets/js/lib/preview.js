// Live previews: sandboxed iframes scaled to fit their frame, loaded only when they scroll near the viewport.
import { esc } from './dom.js?v=20261104-googlecancel1';
import { mascot } from './mascot.js?v=20261104-googlecancel1';

const W0 = 1280;
export function previewHTML(a, { live = false, ratio = '', w = W0 } = {}) {
  const style = ratio ? ` style="aspect-ratio:${ratio}"` : '';
  if (a.previewUrl) return `<div class="pv${live ? ' live' : ''}"${style} data-pv="${esc(a.previewUrl)}" data-w="${w}" data-title="${esc(a.title)}"><div class="pv-loading"></div></div>`;
  if (a.coverUrl) return `<div class="pv"${style}><img class="pv-cover" src="${esc(a.coverUrl)}" alt="${esc(a.title)} cover" loading="lazy"></div>`;
  return `<div class="pv"${style}><div class="pv-fallback">${mascot({ size: 96 })}</div></div>`;
}

const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting && e.target.isConnected) { mount(e.target); io.unobserve(e.target); }
}, { rootMargin: '300px 0px' }) : null;
const ro = 'ResizeObserver' in window ? new ResizeObserver((entries) => entries.forEach((e) => fitPreview(e.target))) : null;

export function fitPreview(box) {
  const f = box.querySelector('iframe'); if (!f) return;
  const w = Number(box.dataset.w) || W0; const s = box.clientWidth / w;
  if (!s) return;
  f.style.width = `${w}px`; f.style.transform = `scale(${s})`; f.style.height = `${box.clientHeight / s}px`;
}
function mount(box) {
  if (box.querySelector('iframe')) return;
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('title', `Live preview of ${box.dataset.title || 'this item'}`);
  f.setAttribute('loading', 'lazy'); f.setAttribute('tabindex', box.classList.contains('live') ? '0' : '-1'); f.setAttribute('aria-hidden', box.classList.contains('live') ? 'false' : 'true');
  f.src = box.dataset.pv;
  f.addEventListener('load', () => { f.classList.add('on'); const l = box.querySelector('.pv-loading'); if (l) l.remove(); });
  box.appendChild(f); fitPreview(box); ro && ro.observe(box);
}
export function hydratePreviews(root = document) {
  root.querySelectorAll('.pv[data-pv]:not([data-ready])').forEach((b) => { b.dataset.ready = '1'; io ? io.observe(b) : mount(b); });
}
export function cleanupPreviews(root) {
  const boxes = [...root.querySelectorAll('.pv[data-pv]')];
  if (root.matches?.('.pv[data-pv]')) boxes.push(root);
  boxes.forEach((b) => { io?.unobserve(b); ro?.unobserve(b); });
}
