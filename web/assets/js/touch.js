// Press feedback for every touchable control. Pure progressive enhancement: the CSS in touch.css does the drawing,
// this file only (1) marks the pressed element with [data-pressed] and tells the CSS where the finger landed,
// (2) keeps the pressed look for a short minimum time so very fast taps are still seen, and
// (3) turns on :active in iOS Safari. It never changes layout, focus, clicks or navigation.
(() => {
  'use strict';
  const PRESS = [
    '.btn', '.icon-btn', '.chip', '.tabs > a', '.tabs > button', '.seg > button', '.pagination button', '.nav a', '.side a',
    '.menu-pop a', '.menu-pop button', '.mobile-nav a', '.mobile-nav button', '.toc a', '.mb-item', '.viewer .files button', '.gbtn',
    '.avatar', '.brand', '.acard .save', '.acard', '.ccard', 'summary', '.linklike', '.switch', '.check', 'button:not(.btn)', '[role="button"]',
  ].join(',');
  const MIN_VISIBLE_MS = 150;
  const root = document.documentElement;

  // Show the "save" button on cards for touch screens (components.css already styles .touch .acard .save).
  const noHover = matchMedia('(hover: none)');
  const markTouch = () => root.classList.toggle('touch', noHover.matches);
  markTouch();
  noHover.addEventListener?.('change', markTouch);
  document.addEventListener('touchstart', () => {}, { passive: true }); // iOS Safari: enables :active

  const down = new WeakMap(); // element -> time it was pressed
  const timers = new WeakMap();
  let current = null;

  function disabled(el) { return el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('fieldset:disabled'); }

  function press(el, e) {
    clearTimeout(timers.get(el));
    const r = el.getBoundingClientRect();
    const x = Math.min(Math.max(e.clientX - r.left, 0), r.width);
    const y = Math.min(Math.max(e.clientY - r.top, 0), r.height);
    el.style.setProperty('--rx', `${x.toFixed(1)}px`);
    el.style.setProperty('--ry', `${y.toFixed(1)}px`);
    el.style.setProperty('--rt', `${Math.ceil(Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) + 8)}px`);
    down.set(el, performance.now());
    el.setAttribute('data-pressed', '');
    current = el;
  }

  function release() {
    const el = current; if (!el) return;
    current = null;
    const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - (down.get(el) || 0)));
    clearTimeout(timers.get(el));
    timers.set(el, setTimeout(() => el.removeAttribute('data-pressed'), wait));
  }

  document.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.isPrimary === false) return;
    const el = e.target instanceof Element ? e.target.closest(PRESS) : null;
    if (!el || disabled(el)) return;
    release(); press(el, e);
  }, { passive: true });

  // pointercancel fires when a touch turns into a scroll, which is the right moment to let go.
  ['pointerup', 'pointercancel', 'dragstart', 'contextmenu'].forEach((type) => document.addEventListener(type, release, { passive: true, capture: true }));

  // A released tab returns from a brief press scale. Ask only the pill layer
  // to remeasure: a synthetic resize also made the dashboard tab strip reveal
  // its selected link and pulled the strip away from the user's swipe.
  document.addEventListener('transitionend', (e) => {
    const el = e.target;
    if (e.propertyName === 'transform' && el instanceof Element && el.isConnected && !el.hasAttribute('data-pressed') &&
        el.matches('.tabs > a, .tabs > button, .seg > button')) {
      window.dispatchEvent(new Event('pui:tabs-release'));
    }
  });
  addEventListener('blur', release);
  addEventListener('pagehide', release);
})();
