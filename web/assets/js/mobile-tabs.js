// Keep the selected dashboard section visible when a soft navigation replaces
// the tab strip. Scroll only the strip, never the page or a user's form.
(() => {
  'use strict';

  function revealCurrentTab() {
    const nav = document.querySelector('.dash-tabs');
    const current = document.body?.dataset.dash;
    if (!nav || !current || !nav.clientWidth) return;
    const tab = Array.from(nav.querySelectorAll('a[data-k]')).find((link) => link.dataset.k === current);
    if (!tab) return;

    const bounds = nav.getBoundingClientRect();
    const item = tab.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(nav).paddingLeft) || 0;
    let delta = 0;
    if (item.left < bounds.left + inset) delta = item.left - bounds.left - inset;
    else if (item.right > bounds.right - inset) delta = item.right - bounds.right + inset;
    if (delta) nav.scrollTo({ left: nav.scrollLeft + delta, behavior: 'instant' });
  }

  const schedule = () => requestAnimationFrame(revealCurrentTab);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule, { once: true });
  else schedule();
  document.addEventListener('pui:navigated', schedule);
  // A synchronous reveal lets the next dashboard pill be measured before an
  // optional shared view-transition snapshot is taken.
  document.addEventListener('pui:beforetransition', revealCurrentTab);
  // Mobile browser chrome or the software keyboard may resize only the height;
  // that must not pull a manually swiped strip back to the selected link.
  let lastViewportWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastViewportWidth) return;
    lastViewportWidth = window.innerWidth;
    schedule();
  }, { passive: true });
})();
