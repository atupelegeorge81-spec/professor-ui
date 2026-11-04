/* Theme switch: dark (default) or light. Loaded in <head> without defer so the saved theme is applied before the first paint
   (no dark flash on a light page). The header button (#theme-btn) is a plain icon: tap it, it spins, the theme changes with a
   circular reveal from the button (browsers without View Transitions, and people who prefer reduced motion, get an instant change).
   The choice is kept in localStorage; if storage is blocked the page simply starts dark every time. */
(function () {
  'use strict';
  var KEY = 'pui-theme'; var root = document.documentElement;
  var reduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function saved() { try { var v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : null; } catch (e) { return null; } }
  function remember(t) { try { localStorage.setItem(KEY, t); } catch (e) { /* storage blocked: fine */ } }
  function current() { return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }
  function paint(t) {
    root.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'light' ? '#f6f2e9' : '#060807');
  }
  function label() {
    var b = document.getElementById('theme-btn'); if (!b) return;
    var txt = current() === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
    b.setAttribute('aria-label', txt); b.setAttribute('title', txt);
  }
  paint(saved() || 'dark');

  function change(next, x, y) {
    function apply() { paint(next); remember(next); label(); }
    if (reduced.matches || typeof document.startViewTransition !== 'function') { apply(); return; }
    root.classList.add('theme-vt');
    var t = document.startViewTransition(apply);
    t.ready.then(function () {
      var r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      root.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 650, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(function () { /* transition skipped: the theme was still applied */ });
    t.finished.then(function () { root.classList.remove('theme-vt'); }, function () { root.classList.remove('theme-vt'); });
  }

  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#theme-btn') : null; if (!b) return;
    var r = b.getBoundingClientRect(); var next = current() === 'light' ? 'dark' : 'light';
    if (!reduced.matches) { b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin'); setTimeout(function () { b.classList.remove('spin'); }, 800); }
    change(next, r.left + r.width / 2, r.top + r.height / 2);
    try { window.dispatchEvent(new CustomEvent('prof:mood', { detail: { mood: next === 'light' ? 'joy' : 'sleepy', ms: 1300 } })); } catch (err) { /* decoration only */ }
  });
  window.addEventListener('storage', function (e) { if (e.key === KEY) { paint(e.newValue === 'light' ? 'light' : 'dark'); label(); } });
  document.addEventListener('DOMContentLoaded', label);
  document.addEventListener('pui:navigated', label);
})();
