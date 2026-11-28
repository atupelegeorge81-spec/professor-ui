// Live previews: sandboxed iframes scaled to fit their frame, loaded only when they scroll near the viewport.
import { esc } from './dom.js?v=20261128-catalog';
import { mascot } from './mascot.js?v=20261128-catalog';

const W0 = 1280;
export function previewHTML(a, { live = false, ratio = '', w = W0 } = {}) {
  const style = ratio ? ` style="aspect-ratio:${ratio}"` : '';
  // Cards show the cover (a picture, or a short muted loop that only plays while the card is on screen). The real demo runs only in live mode.
  // A looping video needs a poster underneath it, otherwise the card is blank until the clip starts.
  // When there is no PNG poster the demo itself is mounted, which is a better card than a still anyway.
  if (!live && a.coverVideoUrl && a.coverUrl) return `<div class="pv pv-vid"${style}><img class="pv-cover" src="${esc(a.coverUrl)}" alt="${esc(a.title)} cover" loading="lazy" decoding="async"><video class="pv-video" muted loop playsinline preload="none" disablepictureinpicture aria-hidden="true" tabindex="-1" data-src="${esc(a.coverVideoUrl)}"></video></div>`;
  if (!live && a.coverVideoUrl && a.previewUrl) return `<div class="pv"${style} data-pv="${esc(a.previewUrl)}" data-w="${w}" data-title="${esc(a.title)}"><div class="pv-loading"></div></div>`;
  if (!live && a.coverVideoUrl) return `<div class="pv pv-vid"${style}><div class="pv-fallback"></div><video class="pv-video" muted loop playsinline preload="none" disablepictureinpicture aria-hidden="true" tabindex="-1" data-src="${esc(a.coverVideoUrl)}"></video></div>`;
  if (!live && a.coverUrl) return `<div class="pv"${style}><img class="pv-cover" src="${esc(a.coverUrl)}" alt="${esc(a.title)} cover" loading="lazy" decoding="async"></div>`;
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
// ---- cover videos: load when near the screen, play only while visible, free the memory when far away, at most 3 at once ----
const MAX_PLAYING = 3; const playing = new Set();
const saveData = () => { try { return !!(navigator.connection && navigator.connection.saveData) || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
function stop(v, unload) {
  playing.delete(v); try { v.pause(); } catch { /* ignore */ }
  v.classList.remove('on');
  if (unload && v.getAttribute('src')) { v.removeAttribute('src'); try { v.load(); } catch { /* ignore */ } }
}
function play(v) {
  if (!v.isConnected) return;
  if (!v.getAttribute('src')) { v.src = v.dataset.src; }
  if (playing.size >= MAX_PLAYING) { const oldest = playing.values().next().value; if (oldest && oldest !== v) stop(oldest, false); }
  playing.add(v);
  const go = v.play(); if (go && go.then) go.then(() => { if (playing.has(v)) v.classList.add('on'); }).catch(() => playing.delete(v));
}
const vio = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const e of entries) {
    const v = e.target; if (!v.isConnected) { stop(v, true); vio.unobserve(v); continue; }
    if (e.isIntersecting && e.intersectionRatio >= 0.35 && document.visibilityState === 'visible') play(v);
    else if (!e.isIntersecting) stop(v, e.boundingClientRect.top < -600 || e.boundingClientRect.top > innerHeight + 600);
    else stop(v, false);
  }
}, { rootMargin: '120px 0px', threshold: [0, 0.35] }) : null;
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') [...playing].forEach((v) => stop(v, false)); });
export function hydratePreviews(root = document) {
  root.querySelectorAll('.pv[data-pv]:not([data-ready])').forEach((b) => { b.dataset.ready = '1'; io ? io.observe(b) : mount(b); });
  if (vio && !saveData()) root.querySelectorAll('video.pv-video:not([data-ready])').forEach((v) => { v.dataset.ready = '1'; vio.observe(v); });
}
export function cleanupPreviews(root) {
  const boxes = [...root.querySelectorAll('.pv[data-pv]')];
  if (root.matches?.('.pv[data-pv]')) boxes.push(root);
  boxes.forEach((b) => { io?.unobserve(b); ro?.unobserve(b); });
  const vids = [...root.querySelectorAll('video.pv-video')]; if (root.matches?.('video.pv-video')) vids.push(root);
  vids.forEach((v) => { vio?.unobserve(v); stop(v, true); });
}
