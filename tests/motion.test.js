'use strict';
// Focused lifecycle and accessibility checks for the progressive motion layer.
// Visual timing and real interaction flows are also checked in a browser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (name) => readFileSync(path.join(root, name), 'utf8');
const source = read('web/assets/js/lib/motion.js').replace(/^export /gm, '') +
  '\n;globalThis.motion = { motionAllowed, scrollBehavior, transitionPage, swapPanel, retireDialog, initMotion, finishDisclosure, captureDashboardPill, slideDashboardPill, enter };';

function harness({ reduced = false, discrete = true } = {}) {
  const listeners = {};
  const preference = { matches: reduced, addEventListener: (name, cb) => { listeners[name] = cb; } };
  const document = { visibilityState: 'visible', addEventListener: () => {}, documentElement: {}, querySelectorAll: () => [] };
  class Element {}
  const context = {
    document, window: { CSS: { supports: () => discrete } }, Element,
    MutationObserver: class { observe() {} },
    matchMedia: () => preference,
    getComputedStyle: () => ({ opacity: '0.5' }),
    requestAnimationFrame: () => 1, addEventListener: () => {},
    setTimeout, clearTimeout, console,
  };
  vm.runInNewContext(source, context, { filename: 'motion.js' });
  return { motion: context.motion, preference, document, listeners };
}

function animation() {
  let resolve, reject;
  const finished = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { finished, cancelled: false, finish: resolve, cancel() { if (!this.cancelled) { this.cancelled = true; reject(new Error('cancelled')); } } };
}
function panel() {
  return { isConnected: true, animations: [], animate(keyframes, options) { const a = animation(); a.keyframes = keyframes; a.options = options; this.animations.push(a); return a; } };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('reduced motion dynamically disables JS animation and smooth programmatic scrolling', () => {
  const { motion, preference } = harness();
  assert.equal(motion.motionAllowed(), true);
  assert.equal(motion.scrollBehavior(), 'smooth');
  preference.matches = true;
  assert.equal(motion.motionAllowed(), false);
  assert.equal(motion.scrollBehavior(), 'instant');
});

test('page transition always commits once, including unsupported and skipped transitions', async () => {
  const h = harness(); let updates = 0;
  await h.motion.transitionPage(() => { updates++; });
  assert.equal(updates, 1, 'no API: immediate fallback');
  h.document.startViewTransition = () => { throw new Error('not available'); };
  await h.motion.transitionPage(() => { updates++; });
  assert.equal(updates, 2, 'synchronous API failure: fallback');
  h.document.startViewTransition = (fn) => ({
    ready: Promise.reject(new Error('snapshot skipped')),
    finished: Promise.reject(new Error('snapshot skipped')),
    updateCallbackDone: Promise.resolve().then(fn),
  });
  await h.motion.transitionPage(() => { updates++; });
  assert.equal(updates, 3, 'a skipped visual snapshot still updates');
  h.preference.matches = true;
  h.document.startViewTransition = () => { throw new Error('must not run'); };
  await h.motion.transitionPage(() => { updates++; });
  assert.equal(updates, 4, 'reduced motion skips view transition');
});

test('panel exits and enters, and rapid changes or aborted pages do not commit stale content', async () => {
  const { motion } = harness();
  const p = panel(); const ctrl = new AbortController(); const updates = [];
  motion.swapPanel(p, () => updates.push('old'), ctrl.signal);
  const old = p.animations[0];
  motion.swapPanel(p, () => updates.push('latest'), ctrl.signal);
  assert.equal(old.cancelled, true);
  assert.equal(p.animations[1].options.duration, 90);
  p.animations[1].finish(); await flush();
  assert.deepEqual(updates, ['latest']);
  assert.equal(p.animations[2].options.duration, 210);
  p.animations[2].finish(); await flush();
  const p2 = panel();
  motion.swapPanel(p2, () => updates.push('aborted'), ctrl.signal);
  ctrl.abort(); p2.animations[0].finish(); await flush();
  assert.deepEqual(updates, ['latest']);
  assert.equal(p2.animations[0].cancelled, true);
});

test('changing to reduced motion during an exit commits the latest panel immediately', async () => {
  const h = harness(); h.motion.initMotion();
  const p = panel(); const simple = panel(); let updates = 0;
  h.motion.swapPanel(p, () => { updates++; }); h.motion.enter(simple);
  h.preference.matches = true; h.listeners.change({ matches: true });
  assert.equal(updates, 1);
  assert.equal(p.animations[0].cancelled, true);
  assert.equal(simple.animations[0].cancelled, true);
  await flush();
  assert.equal(updates, 1, 'cancelled completion cannot commit twice');
});

test('dashboard pill animates the real clipped element from its previous screen position', () => {
  const h = harness(); const p = panel();
  p.style = { transform: 'translate3d(100px, 5px, 0)', width: '80px' };
  p.getBoundingClientRect = () => ({ left: 35, width: 90 });
  const selected = { matches: () => true, getBoundingClientRect: () => ({ left: 70, top: 35 }) };
  const nav = { clientWidth: 200, clientLeft: 0, clientTop: 0, scrollLeft: 40, scrollTop: 0,
    children: [selected, p], querySelector: () => p, getBoundingClientRect: () => ({ left: 10, top: 30 }) };
  const root = { querySelector: () => nav };
  const previous = h.motion.captureDashboardPill(root);
  assert.equal(previous.left, 35); assert.equal(previous.width, 90);
  h.motion.slideDashboardPill(root, previous);
  assert.equal(p.animations.length, 1);
  assert.equal(p.animations[0].keyframes[0].transform, 'translate3d(65px, 5px, 0)');
  assert.equal(p.animations[0].keyframes[1].transform, p.style.transform);
  assert.equal(p.animations[0].options.duration, 300);
  p.animations[0].finish();
  h.preference.matches = true; h.motion.slideDashboardPill(root, previous);
  assert.equal(p.animations.length, 1, 'reduced motion skips the slide');
});

test('dialog removal is delayed only for supported motion and never changes the decision', () => {
  const make = () => {
    const handlers = {};
    return { isConnected: true, open: false, removed: false,
      addEventListener: (name, fn) => { handlers[name] = fn; },
      removeEventListener: (name) => { delete handlers[name]; },
      remove() { this.removed = true; },
      end() { handlers.transitionend?.({ target: this, propertyName: 'opacity' }); },
    };
  };
  const a = make(); harness().motion.retireDialog(a);
  assert.equal(a.removed, false); a.end(); assert.equal(a.removed, true);
  const b = make(); harness({ reduced: true }).motion.retireDialog(b); assert.equal(b.removed, true);
  const c = make(); harness({ discrete: false }).motion.retireDialog(c); assert.equal(c.removed, true);
});

test('site-wide enhancements preserve semantic controls and graceful fallbacks', () => {
  const css = read('web/assets/css/motion.css');
  const head = read('web/layouts/_head.html');
  const router = read('web/assets/js/lib/router.js');
  const asset = read('web/assets/js/pages/asset.js');
  const motion = read('web/assets/js/lib/motion.js');
  assert.match(head, /motion\.css\?v=20261102-motion1/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /\.pui-motion-pill[\s\S]*?pointer-events:\s*none/);
  assert.match(motion, /aria-hidden/);
  assert.match(motion, /ArrowLeft[\s\S]*ArrowRight/);
  assert.match(router, /await transitionPage\(/);
  assert.match(router, /id !== navigationId \|\| signal\.aborted/);
  assert.match(asset, /aria-controls="tab-body"/);
  assert.match(asset, /request !== tabRequest \|\| tab !== 'reviews'/);
  assert.match(asset, /fitPreview\(preview\)/);
});
