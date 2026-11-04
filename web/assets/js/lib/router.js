// Progressive same-origin navigation. Each request still reaches the server so
// its page-level auth checks, redirects and cache policy remain authoritative.
import { updateConfig } from './dom.js?v=20261104-googlecancel1';
import { cleanupFX } from './boot.js?v=20261104-googlecancel1';
import { installNavigator, navigate } from './navigate.js?v=20261104-googlecancel1';
import { initMotion, syncMotion, transitionPage, captureDashboardPill, slideDashboardPill } from './motion.js?v=20261104-googlecancel1';

const modules = {
  home: () => import('../pages/home.js?v=20261104-googlecancel1'),
  explore: () => import('../pages/explore.js?v=20261104-googlecancel1'),
  asset: () => import('../pages/asset.js?v=20261104-googlecancel1'),
  login: () => import('../pages/login.js?v=20261104-googlecancel1'),
  signup: () => import('../pages/signup.js?v=20261104-googlecancel1'),
  'verify-email': () => import('../pages/verify-email.js?v=20261104-googlecancel1'),
  'forgot-password': () => import('../pages/forgot-password.js?v=20261104-googlecancel1'),
  'reset-password': () => import('../pages/reset-password.js?v=20261104-googlecancel1'),
  checkout: () => import('../pages/checkout.js?v=20261104-googlecancel1'),
  success: () => import('../pages/success.js?v=20261104-googlecancel1'),
  member: () => import('../pages/member.js?v=20261104-googlecancel1'),
  admin: () => import('../pages/admin.js?v=20261104-googlecancel1'),
  static: () => import('../pages/static.js?v=20261104-googlecancel1'),
  'dev-mailbox': () => import('../pages/dev-mailbox.js?v=20261104-googlecancel1'),
  'dev-states': () => import('../pages/dev-states.js?v=20261104-googlecancel1'),
};

let current = null;
let pending = null;
let navigationId = 0;
let lastRendered = location.href;
let historyIndex = Number.isInteger(history.state?.puiIndex) ? history.state.puiIndex : 0;
let returningToDirtyPage = false;

function makeScope(root) {
  const controller = new AbortController();
  const cleanups = [];
  // Dynamic lists replace preview cards within a view. Release observers for
  // removed cards as well as for the whole page when it unmounts.
  const removals = new MutationObserver((records) => records.forEach((record) => record.removedNodes.forEach((node) => {
    if (node.nodeType === 1 && !node.isConnected) cleanupFX(node);
  })));
  removals.observe(root, { childList: true, subtree: true });
  cleanups.push(() => removals.disconnect());
  return {
    root,
    signal: controller.signal,
    onCleanup(fn) { if (typeof fn === 'function') cleanups.push(fn); },
    go(url, options) { if (!controller.signal.aborted) return navigate(url, options); },
    title(value) { if (!controller.signal.aborted) document.title = value; },
    dispose() {
      controller.abort();
      for (const fn of cleanups.splice(0)) { try { fn(); } catch (e) { console.error('[page cleanup]', e); } }
      cleanupFX(root);
    },
  };
}

function internalPage(url) {
  if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return false;
  if (/^\/(?:api|assets|p|m|storage)(?:\/|$)/.test(url.pathname)) return false;
  if (url.pathname === '/favicon.ico' || url.pathname === '/favicon.svg') return false;
  return true;
}
function isDirty() { return !!document.querySelector('form[data-unsaved="true"]'); }
function canLeave() {
  return !isDirty() || window.confirm('You have unsaved changes. Leave this page without saving?');
}
function markBusy(busy) {
  document.documentElement.classList.toggle('pui-navigating', busy);
  document.querySelector('#main')?.setAttribute('aria-busy', busy ? 'true' : 'false');
}
function rememberScroll() {
  const state = history.state && typeof history.state === 'object' ? history.state : {};
  history.replaceState({ ...state, puiIndex: historyIndex, puiScroll: [scrollX, scrollY] }, '', location.href);
}
function configFrom(doc) {
  try { return JSON.parse(doc.getElementById('pui-config')?.textContent || '{}'); }
  catch { return null; }
}
function updateHead(doc) {
  document.title = doc.title || document.title;
  for (const selector of ['meta[name="description"]', 'meta[name="theme-color"]']) {
    const old = document.head.querySelector(selector), next = doc.head.querySelector(selector);
    if (old && next) old.setAttribute('content', next.getAttribute('content') || '');
  }
}
function focusAndScroll(url, restore, scope) {
  const main = document.querySelector('#main');
  if (main) { if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1'); main.focus({ preventScroll: true }); }
  if (Array.isArray(restore)) {
    const x = restore[0] || 0, y = restore[1] || 0;
    let observer, timer, stopped = false;
    const stop = () => {
      if (stopped) return; stopped = true;
      observer?.disconnect(); clearTimeout(timer);
      ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((type) => window.removeEventListener(type, stop));
    };
    const attempt = () => {
      if (stopped || scope.signal.aborted) return stop();
      window.scrollTo({ left: x, top: y, behavior: 'instant' });
      // Data-driven views initially contain only a short shell. Wait for their
      // content to grow before restoring a deeper back/forward scroll position.
      if (document.documentElement.scrollHeight - innerHeight >= y - 2) stop();
    };
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((type) => window.addEventListener(type, stop, { passive: true, once: true }));
    if ('ResizeObserver' in window) { observer = new ResizeObserver(attempt); observer.observe(document.body); }
    timer = setTimeout(stop, 2500);
    scope.onCleanup(stop);
    attempt();
    return;
  }
  if (url.hash) {
    let id = ''; try { id = decodeURIComponent(url.hash.slice(1)); } catch { id = url.hash.slice(1); }
    const target = document.getElementById(id);
    if (target) { target.scrollIntoView({ behavior: 'instant' }); return; }
  }
  window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
}
function failNotice() {
  let bar = document.getElementById('navigation-error');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'navigation-error'; bar.className = 'navigation-error'; bar.setAttribute('role', 'alert');
    bar.textContent = 'Could not open that page. Check your connection and try again.';
    document.body.prepend(bar);
    setTimeout(() => bar.remove(), 6000);
  }
}

async function openPage(target, options = {}) {
  const url = target instanceof URL ? target : new URL(String(target), location.href);
  if (!internalPage(url)) { if (options.replace) location.replace(url.href); else location.assign(url.href); return; }
  const dirtyAtStart = isDirty();
  if (!options.pop && !options.ignoreDirty && !canLeave()) return;
  const id = ++navigationId;
  pending?.abort();
  pending = new AbortController();
  const signal = pending.signal;
  markBusy(true);
  try {
    const response = await fetch(url.href, { method: 'GET', credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'text/html', 'X-PUI-Navigation': '1' }, signal });
    if (id !== navigationId) return;
    const resolved = new URL(response.url || url.href, location.href);
    if (!internalPage(resolved)) { location.assign(resolved.href); return; }
    if (!response.redirected && url.hash) resolved.hash = url.hash;
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) { location.assign(resolved.href); return; }
    const html = await response.text();
    if (id !== navigationId) return;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const script = doc.body?.dataset.script;
    const loader = modules[script];
    if (!loader || !doc.querySelector('#main')) { location.assign(resolved.href); return; }
    const module = await loader();
    if (id !== navigationId) return;
    if (typeof module.mount !== 'function') throw new Error('Page module has no mount function');
    const previousPill = doc.querySelector('.dash-tabs') ? captureDashboardPill() : null;
    const commit = () => {
      // The transition update may be queued until the next frame. A newer
      // navigation or a newly dirty form must still take precedence.
      if (id !== navigationId || signal.aborted) return;
      if (!options.pop && !options.ignoreDirty && !dirtyAtStart && isDirty() && !canLeave()) return;
      if (!options.pop) rememberScroll();
      // Announcements can outlive the page that triggered them (e.g. Save).
      const toasts = document.querySelector('body > .toasts');
      current?.dispose();
      const body = document.importNode(doc.body, true);
      if (toasts) body.appendChild(toasts);
      document.body.replaceWith(body);
      updateConfig(configFrom(doc));
      updateHead(doc);
      if (options.pop) {
        history.replaceState({ ...(history.state || {}), puiIndex: historyIndex }, '', resolved.href);
      } else if (options.replace) history.replaceState({ puiIndex: historyIndex, puiScroll: [0, 0] }, '', resolved.href);
      else { historyIndex += 1; history.pushState({ puiIndex: historyIndex, puiScroll: [0, 0] }, '', resolved.href); }
      lastRendered = resolved.href;
      current = makeScope(body);
      focusAndScroll(resolved, options.restoreScroll, current);
      // Mark the server-authorized section before the visual snapshot. The
      // normal boot process still checks and updates the account information.
      if (body.dataset.dash) body.querySelectorAll('[data-k]').forEach((a) => {
        if (a.dataset.k === body.dataset.dash) a.setAttribute('aria-current', 'page');
      });
      document.dispatchEvent(new Event('pui:beforetransition'));
      syncMotion(body);
      slideDashboardPill(body, previousPill);
      module.mount(current);
      document.dispatchEvent(new CustomEvent('pui:navigated', { detail: { url: resolved.href, page: body.dataset.page } }));
    };
    // A document snapshot sits above all content and would obscure a sliding
    // pill/labels. In a visible dashboard strip, animate the real pill instead.
    if (previousPill) commit(); else await transitionPage(commit);
  } catch (e) {
    if (e.name !== 'AbortError' && id === navigationId) {
      console.error('[navigation] could not open page:', e);
      // A rejected back/forward navigation must not leave a mismatched URL.
      if (options.pop) { location.assign(location.href); return; }
      failNotice();
    }
  } finally {
    if (id === navigationId) { pending = null; markBusy(false); }
  }
}

export async function startRouter() {
  initMotion();
  installNavigator(openPage);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  history.replaceState({ ...(history.state || {}), puiIndex: historyIndex }, '', location.href);
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const a = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('download') || a.hasAttribute('data-native') || (a.target && a.target !== '_self') || a.relList.contains('external') || a.closest('[contenteditable="true"]')) return;
    const url = new URL(a.href, location.href);
    if (!internalPage(url)) return;
    // Native same-document anchors preserve browser and accessibility behavior.
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    event.preventDefault();
    openPage(url);
  });
  // Native GET forms such as the 404 search also navigate within the app.
  document.addEventListener('submit', (event) => {
    if (event.defaultPrevented || !(event.target instanceof HTMLFormElement)) return;
    const form = event.target, button = event.submitter;
    const method = button?.hasAttribute('formmethod') ? button.formMethod : form.method;
    if (form.hasAttribute('data-native') || (method || 'get').toLowerCase() !== 'get') return;
    const target = button?.hasAttribute('formtarget') ? button.formTarget : form.target;
    if (target && target !== '_self') return;
    const action = button?.hasAttribute('formaction') ? button.formAction : form.action;
    const url = new URL(action || location.href, location.href);
    if (!internalPage(url)) return;
    const data = new FormData(form, button || undefined), params = new URLSearchParams();
    for (const [name, value] of data) { if (typeof value !== 'string') return; params.append(name, value); }
    url.search = params.toString();
    event.preventDefault();
    openPage(url);
  });
  document.addEventListener('input', (e) => { const f = e.target?.form; if (f?.hasAttribute('data-unsaved-guard')) f.dataset.unsaved = 'true'; });
  document.addEventListener('change', (e) => { const f = e.target?.form; if (f?.hasAttribute('data-unsaved-guard')) f.dataset.unsaved = 'true'; });
  window.addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pui:historychange', () => { lastRendered = location.href; });
  window.addEventListener('hashchange', () => { lastRendered = location.href; });
  window.addEventListener('popstate', (e) => {
    if (returningToDirtyPage) { returningToDirtyPage = false; return; }
    // Native hash-only changes within the rendered document need no remount.
    const next = new URL(location.href), prev = new URL(lastRendered);
    if (next.pathname === prev.pathname && next.search === prev.search && next.hash !== prev.hash) { lastRendered = next.href; return; }
    const nextIndex = e.state?.puiIndex;
    if (isDirty() && !canLeave()) {
      if (Number.isInteger(nextIndex) && nextIndex !== historyIndex) { returningToDirtyPage = true; history.go(historyIndex - nextIndex); }
      else history.pushState({ puiIndex: historyIndex }, '', lastRendered);
      return;
    }
    if (Number.isInteger(nextIndex)) historyIndex = nextIndex;
    openPage(next, { pop: true, restoreScroll: e.state?.puiScroll });
  });
  let scrollFrame = 0;
  window.addEventListener('scroll', () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; if (!pending && !returningToDirtyPage) rememberScroll(); }); }, { passive: true });

  const loader = modules[document.body.dataset.script];
  if (!loader) return;
  const initialId = navigationId;
  try {
    const module = await loader();
    if (navigationId !== initialId) return;
    current = makeScope(document.body);
    module.mount(current);
  } catch (e) { console.error('[navigation] initial page failed:', e); failNotice(); }
}
