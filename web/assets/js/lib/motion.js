// Motion is a progressive enhancement: the application keeps its normal
// navigation, native controls and state changes when any animation is absent.
const SELECTORS = '.tabs, .seg';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
export const motionAllowed = () => !reduceMotion.matches;
export const scrollBehavior = () => motionAllowed() ? 'smooth' : 'instant';

const navStates = new WeakMap();
const navs = new Set();
const queued = new Set();
let frame = 0;
let initialized = false;
const activeSimpleAnimations = new Set();

function trackSimple(animation) {
  activeSimpleAnimations.add(animation);
  animation.finished.then(() => activeSimpleAnimations.delete(animation), () => activeSimpleAnimations.delete(animation));
}

function selectedItem(nav) {
  return Array.from(nav.children).find((el) => el.matches('button[aria-selected="true"], a[aria-current="page"], button[aria-pressed="true"]'));
}

function syncPill(nav) {
  if (!nav.isConnected) return;
  const active = selectedItem(nav);
  const box = nav.getBoundingClientRect();
  const item = active?.getBoundingClientRect();
  let state = navStates.get(nav);
  if (!active || !box.width || !item?.width || !item.height) {
    if (state) { state.pill.hidden = true; nav.classList.remove('pui-pill-ready'); }
    return;
  }
  if (!state) {
    const pill = document.createElement('span');
    pill.className = 'pui-motion-pill';
    pill.setAttribute('aria-hidden', 'true');
    // Do not interfere with the actual links, buttons or focus handling.
    pill.style.transition = 'none';
    nav.appendChild(pill);
    state = { pill, observer: null };
    navStates.set(nav, state); navs.add(nav);
    if ('ResizeObserver' in window) {
      state.observer = new ResizeObserver(() => queue(nav));
      state.observer.observe(nav);
    }
  }
  const pill = state.pill;
  pill.hidden = false;
  // The position is in the strip's scrollable coordinate space, so the pill
  // follows the selected tab even while the mobile strip is swiped.
  const x = item.left - box.left + nav.scrollLeft - nav.clientLeft;
  const y = item.top - box.top + nav.scrollTop - nav.clientTop;
  pill.style.width = `${item.width}px`;
  pill.style.height = `${item.height}px`;
  pill.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  nav.classList.add('pui-pill-ready');
  if (pill.style.transition === 'none') requestAnimationFrame(() => { if (pill.isConnected) pill.style.removeProperty('transition'); });
}

function queue(nav) {
  if (!nav || !nav.isConnected) return;
  queued.add(nav);
  if (!frame) frame = requestAnimationFrame(() => {
    frame = 0;
    for (const item of queued) syncPill(item);
    queued.clear();
  });
}

function eachNav(root, callback) {
  if (!(root instanceof Element) && root !== document) return;
  if (root.matches?.(SELECTORS)) callback(root);
  root.querySelectorAll(SELECTORS).forEach(callback);
}

function release(root) {
  eachNav(root, (nav) => {
    if (nav.isConnected) return;
    const state = navStates.get(nav);
    state?.observer?.disconnect();
    state?.pill.remove();
    nav.classList.remove('pui-pill-ready');
    navStates.delete(nav); navs.delete(nav); queued.delete(nav);
  });
}

// Called synchronously after an SPA body swap so the shared dashboard pill is
// ready for a view-transition snapshot. The observer handles later async UI.
export function syncMotion(root = document) { eachNav(root, syncPill); }

export function initMotion() {
  if (initialized) return;
  initialized = true;
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        queue(record.target.closest(SELECTORS));
        continue;
      }
      let meaningful = false;
      for (const node of record.addedNodes) {
        if (!(node instanceof Element) || node.classList.contains('pui-motion-pill')) continue;
        meaningful = true; eachNav(node, queue);
      }
      for (const node of record.removedNodes) {
        if (!(node instanceof Element) || node.classList.contains('pui-motion-pill')) continue;
        meaningful = true; release(node);
      }
      if (meaningful) queue(record.target.closest?.(SELECTORS));
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-current', 'aria-pressed'] });
  addEventListener('resize', () => navs.forEach(queue), { passive: true });
  // Press feedback changes a tab's measured rectangle briefly. Re-align the
  // highlight without pretending the viewport resized or moving the strip.
  addEventListener('pui:tabs-release', () => navs.forEach(queue));
  document.addEventListener('keydown', tabKeyboard);
  document.addEventListener('click', disclosureClick);
  reduceMotion.addEventListener?.('change', (event) => {
    if (!event.matches) return;
    for (const state of [...activePanels]) state.finishImmediately();
    for (const details of [...activeDisclosures]) finishDisclosure(details);
    for (const animation of [...activeSimpleAnimations]) animation.cancel();
  });
  syncMotion();
}

// For mobile dashboard-to-dashboard navigation, move the real pill within the
// new scroll strip rather than extracting a snapshot above its labels. This
// preserves overflow clipping, hit testing and legible text during the slide.
export function captureDashboardPill(root = document) {
  const nav = root.querySelector('.dash-tabs');
  const pill = nav?.querySelector('.pui-motion-pill');
  if (!nav?.clientWidth || !pill || typeof pill.animate !== 'function') return null;
  const rect = pill.getBoundingClientRect();
  return rect.width ? { left: rect.left, width: rect.width } : null;
}

export function slideDashboardPill(root, previous) {
  if (!previous || !motionAllowed()) return;
  const nav = root.querySelector('.dash-tabs'); const pill = nav?.querySelector('.pui-motion-pill');
  const active = nav && selectedItem(nav);
  if (!nav?.clientWidth || !pill || !active || typeof pill.animate !== 'function') return;
  const box = nav.getBoundingClientRect(), item = active.getBoundingClientRect();
  const x = previous.left - box.left + nav.scrollLeft - nav.clientLeft;
  const y = item.top - box.top + nav.scrollTop - nav.clientTop;
  const animation = pill.animate([
    { transform: `translate3d(${x}px, ${y}px, 0)`, width: `${previous.width}px` },
    { transform: pill.style.transform, width: pill.style.width },
  ], { duration: 300, easing: 'cubic-bezier(.22,.8,.24,1)' });
  trackSimple(animation);
}

function tabKeyboard(event) {
  const tab = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
  const list = tab?.closest('[role="tablist"]');
  if (!list || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const tabs = Array.from(list.querySelectorAll('[role="tab"]')).filter((el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true');
  const index = tabs.indexOf(tab);
  if (index < 0 || !tabs.length) return;
  let next = index;
  if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
  if (event.key === 'Home') next = 0;
  if (event.key === 'End') next = tabs.length - 1;
  event.preventDefault(); tabs[next].focus(); tabs[next].click();
}

// Native view transitions are optional. A failed/skipped snapshot must never
// prevent the application update or produce unhandled promise rejections.
export async function transitionPage(update) {
  if (!motionAllowed() || document.visibilityState !== 'visible' || typeof document.startViewTransition !== 'function') return update();
  let called = false;
  try {
    const transition = document.startViewTransition(() => { called = true; return update(); });
    transition.ready.catch(() => {});
    transition.finished.catch(() => {});
    await transition.updateCallbackDone;
  } catch (error) {
    if (!called) return update();
    throw error;
  }
}

const panelStates = new WeakMap();
const activePanels = new Set();
// Exit the old panel briefly, swap immediately afterwards, then enter the new
// one. Rapid changes cancel the old request, so the last selected tab wins.
export function swapPanel(panel, update, signal) {
  const old = panelStates.get(panel);
  const opacity = old ? Number.parseFloat(getComputedStyle(panel).opacity) : 1;
  old?.cancel();
  if (!panel.isConnected || signal?.aborted) return;
  if (!motionAllowed() || typeof panel.animate !== 'function') { update(); return; }
  const record = { animation: null, cancel: null, phase: 'exit', finishImmediately: null };
  const cancel = () => {
    signal?.removeEventListener('abort', cancel);
    if (panelStates.get(panel) === record) panelStates.delete(panel);
    activePanels.delete(record);
    record.animation?.cancel();
  };
  record.cancel = cancel;
  record.finishImmediately = () => {
    const shouldUpdate = record.phase === 'exit' && panel.isConnected && !signal?.aborted;
    cancel();
    if (shouldUpdate) { try { update(); } catch (error) { console.error('[motion] panel update failed:', error); } }
  };
  panelStates.set(panel, record); activePanels.add(record);
  signal?.addEventListener('abort', cancel, { once: true });
  record.animation = panel.animate([
    { opacity: Number.isFinite(opacity) ? opacity : 1, transform: 'translateY(0)' },
    { opacity: 0, transform: 'translateY(-3px)' },
  ], { duration: 90, easing: 'ease-in', fill: 'forwards' });
  const exit = record.animation;
  exit.finished.then(() => {
    if (panelStates.get(panel) !== record || !panel.isConnected || signal?.aborted) return cancel();
    exit.cancel();
    record.phase = 'enter';
    try { update(); } catch (error) { cancel(); console.error('[motion] panel update failed:', error); return; }
    record.animation = panel.animate([
      { opacity: 0, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration: 210, easing: 'cubic-bezier(.2,.7,.2,1)' });
    record.animation.finished.then(cancel, () => { if (panelStates.get(panel) === record) cancel(); });
  }, () => { if (panelStates.get(panel) === record) cancel(); });
}

export function enter(element) {
  if (!element?.isConnected || !motionAllowed() || typeof element.animate !== 'function') return;
  const animation = element.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' });
  trackSimple(animation);
}

// Dialog.close() still resolves the user's decision immediately. Only removal
// of the already-closed visual element is deferred when discrete top-layer
// transitions exist; otherwise older browsers remove it at once.
export function retireDialog(dialog) {
  const discrete = window.CSS?.supports?.('transition-behavior', 'allow-discrete') && window.CSS?.supports?.('overlay', 'auto');
  if (!dialog.isConnected || !motionAllowed() || !discrete) { dialog.remove(); return; }
  let timer;
  const remove = (event) => {
    if (event && (event.target !== dialog || event.propertyName !== 'opacity')) return;
    clearTimeout(timer); dialog.removeEventListener('transitionend', remove);
    if (!dialog.open) dialog.remove();
  };
  dialog.addEventListener('transitionend', remove);
  timer = setTimeout(remove, 280);
}

const disclosures = new WeakMap();
const activeDisclosures = new Set();
// Commit the intended state before search filters or removes an animating FAQ.
export function finishDisclosure(details) {
  const state = disclosures.get(details);
  if (!state) return;
  disclosures.delete(details); activeDisclosures.delete(details);
  state.animation.cancel();
  details.style.removeProperty('height'); details.style.removeProperty('overflow');
  details.classList.remove('pui-closing');
  details.open = state.open;
}

function disclosureClick(event) {
  const summary = event.target instanceof Element ? event.target.closest('summary') : null;
  const details = summary?.parentElement;
  if (!details?.matches('.faq-group details') || event.defaultPrevented || !motionAllowed() || typeof details.animate !== 'function') return;
  event.preventDefault();
  const previous = disclosures.get(details);
  const nextOpen = !(previous ? previous.open : details.open);
  const start = details.getBoundingClientRect().height;
  if (previous) finishDisclosure(details);
  // Open before measuring the expanded height; close only after the visual exit.
  details.open = true;
  details.style.overflow = 'hidden';
  const end = nextOpen ? details.scrollHeight : summary.offsetHeight;
  details.classList.toggle('pui-closing', !nextOpen);
  const animation = details.animate([{ height: `${start}px` }, { height: `${end}px` }], { duration: nextOpen ? 260 : 190, easing: nextOpen ? 'cubic-bezier(.2,.7,.2,1)' : 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  const state = { animation, open: nextOpen };
  disclosures.set(details, state); activeDisclosures.add(details);
  animation.finished.then(() => { if (disclosures.get(details) === state) finishDisclosure(details); }, () => {
    if (disclosures.get(details) !== state) return;
    disclosures.delete(details); activeDisclosures.delete(details);
    details.style.removeProperty('height'); details.style.removeProperty('overflow'); details.classList.remove('pui-closing');
  });
}
