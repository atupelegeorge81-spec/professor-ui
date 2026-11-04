import { boot as pageBoot } from '../lib/boot.js?v=20261104-googlecancel1';
import { $ as page$, $$ as page$$, cfg, esc } from '../lib/dom.js?v=20261104-googlecancel1';
import { mascot } from '../lib/mascot.js?v=20261104-googlecancel1';
import { finishDisclosure } from '../lib/motion.js?v=20261104-googlecancel1';

export function mount(scope) {
  const $ = (selector, root = scope.root) => page$(selector, root);
  const $$ = (selector, root = scope.root) => page$$(selector, root);
  const boot = (options = {}) => pageBoot({ ...options, scope });

// Small behaviours for static pages: error mascot, FAQ search, table of contents, support email.

boot();
const m = $('#m'); if (m) m.innerHTML = mascot({ size: 120, mood: m.dataset.mood || 'sad', shadow: true });

const q = $('#faq-q');
if (q) {
  const items = $$('#faq details');
  q.addEventListener('input', () => {
    const t = q.value.trim().toLowerCase(); let any = false;
    items.forEach((d) => { finishDisclosure(d); const hit = !t || d.textContent.toLowerCase().includes(t); d.hidden = !hit; if (hit) any = true; if (t && hit) d.open = true; });
    $$('.faq-group').forEach((g) => { g.hidden = !$$('details', g).some((d) => !d.hidden); });
    $('#faq-none').hidden = any;
  });
  const mail = $('#mail'); if (mail && cfg.supportEmail) { mail.href = `mailto:${cfg.supportEmail}`; } else if (mail) { mail.removeAttribute('href'); mail.setAttribute('aria-disabled', 'true'); mail.classList.remove('btn-primary'); mail.style.opacity = '.6'; mail.style.pointerEvents = 'none'; $('#mail-note').textContent = 'The store owner has not set a support email yet. It is added in Admin, Settings.'; }
}

const toc = $('.toc');
if (toc) {
  const hs = $$('.prose h2[id]');
  toc.innerHTML = `<b>On this page</b>${hs.map((h) => `<a href="#${esc(h.id)}">${esc(h.textContent)}</a>`).join('')}`;
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) $$('a', toc).forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === `#${e.target.id}`)); }), { rootMargin: '-30% 0px -60% 0px' });
  hs.forEach((h) => io.observe(h));
  scope.onCleanup(() => io.disconnect());
}

}
