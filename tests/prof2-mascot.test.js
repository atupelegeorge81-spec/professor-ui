'use strict';
// The new beta keeps its expressive mascot. These tests protect its motion
// lifecycle, white-eyed branding, responsive touch fixes and routed search.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

test('prof2 drawing preserves its 24 expressions and white-eyed gold branding', async () => {
  const source = read('web/assets/js/lib/mascot.js');
  const mod = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  assert.equal(mod.EMOTIONS.length, 24);
  assert.equal(new Set(mod.EMOTIONS).size, 24);
  for (const e of ['love', 'sparkle', 'shy', 'sleep', 'tickle', 'think', 'dizzy', 'wink-l', 'wink-r']) {
    assert.ok(mod.EMOTIONS.includes(e), e);
    assert.match(mod.mascot({ mood: e }), new RegExp(`data-e="${e}"`));
  }
  assert.equal(mod.normalizeMood('happy'), 'neutral');
  assert.equal(mod.normalizeMood('oh'), 'surprised');
  assert.equal(mod.normalizeMood('not-a-mood'), 'neutral');
  const markup = mod.mascot({ size: 96, shadow: true });
  assert.match(markup, /width="96" height="96"/);
  assert.equal((markup.match(/class="pill"/g) || []).length, 2);
  assert.match(markup, /m-shadow/);
  assert.match(read('web/assets/css/mascot.css'), /--m-eye:\s*#fff;\s*--m-line:\s*#fff/);
  assert.equal((read('web/assets/img/favicon.svg').match(/fill="#fff"/g) || []).length, 2);
  for (const layout of ['_header.html', '_footer.html', 'auth.html']) {
    const html = read(`web/layouts/${layout}`);
    assert.match(html, /class="mascot mark"/);
    assert.equal((html.match(/class="pill"/g) || []).length, 2, layout);
  }
});

function harness({ ioSupported = true, reduced = false, random } = {}) {
  let next = 1, now = 1000;
  const timers = new Map(), handlers = new Map(), storage = new Map([['pui-mascot-paused', '1']]);
  let storageReads = 0;
  const rm = { matches: reduced, callbacks: [], addEventListener(type, f) { if (type === 'change') this.callbacks.push(f); } };
  const makeSvg = () => {
    const attrs = new Map(), style = new Map(), css = new Set();
    return {
      isConnected: true, dataset: { base: 'neutral', e: 'neutral' },
      style: { setProperty: (k, v) => style.set(k, v), getPropertyValue: (k) => style.get(k) || '' },
      classList: { add: (v) => css.add(v), remove: (v) => css.delete(v), contains: (v) => css.has(v) },
      setAttribute: (k, v) => attrs.set(k, v),
      getAttribute: (k) => attrs.get(k),
      getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 100 }),
    };
  };
  const a = makeSvg(), b = makeSvg();
  const record = (where, name, fn) => {
    const key = `${where}:${name}`;
    if (!handlers.has(key)) handlers.set(key, []);
    handlers.get(key).push(fn);
  };
  const document = {
    documentElement: {},
    visibilityState: 'visible',
    addEventListener: (name, fn) => record('document', name, fn),
    querySelectorAll: (selector) => selector === 'svg.mascot[data-live]' ? [a, b] : [],
  };
  let io;
  class IO {
    constructor(fn) { this.fn = fn; io = this; }
    observe() {}
    unobserve() {}
  }
  const ctx = {
    document, performance: { now: () => now },
    matchMedia: () => rm,
    localStorage: { getItem: (k) => { storageReads++; return storage.get(k) || null; }, setItem: (k, v) => storage.set(k, v) },
    addEventListener: (name, fn) => record('window', name, fn),
    setTimeout(fn, delay) { const id = next++; timers.set(id, { fn, delay }); return id; },
    clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => { const id = next++; timers.set(id, { fn, delay: 16 }); return id; },
    cancelAnimationFrame: (id) => timers.delete(id),
    MutationObserver: class { observe() {} },
    console,
  };
  ctx.window = ctx;
  if (random) ctx.Math = Object.assign(Object.create(Math), { random });
  if (ioSupported) ctx.IntersectionObserver = IO;
  let src = read('web/assets/js/lib/mascot-life.js')
    .replace(/^import \{ normalizeMood \} from .*;$/m, "const normalizeMood = m => m || 'neutral';")
    .replace(/^export function /gm, 'function ');
  src += '\nglobalThis.__test = { states, scan, emote, activity, motionOff, applyMotionPreference };';
  vm.runInNewContext(src, ctx, { filename: 'mascot-life.js' });
  return {
    a, b, rm, timers, storage, ctx,
    storageReads: () => storageReads,
    enter(entries) { assert.ok(io); io.fn(entries); },
    emit(where, name, event = {}) { (handlers.get(`${where}:${name}`) || []).forEach((fn) => fn(event)); },
    changeReduced(value) { rm.matches = value; rm.callbacks.forEach((fn) => fn({ matches: value })); },
    advance(ms) { now += ms; },
  };
}

test('removed pause preference no longer disables the mascot', () => {
  const h = harness();
  h.enter([{ target: h.a, isIntersecting: true }, { target: h.b, isIntersecting: false }]);
  assert.equal(h.storage.get('pui-mascot-paused'), '1', 'simulates an old saved setting');
  assert.equal(h.storageReads(), 0, 'removed setting is not read');
  assert.equal(h.ctx.__test.motionOff(), false);
  assert.ok([...h.timers.values()].some((t) => t.delay === 40000), 'normal idle lifecycle still runs');
});

test('device reduced-motion preference still stops and restarts mascot movement', () => {
  const h = harness();
  h.enter([{ target: h.a, isIntersecting: true }]);
  h.a.classList.add('blink'); h.a.style.setProperty('--gx', '8.0');
  h.ctx.__test.emote(h.ctx.__test.states.get(h.a), 'sleep', 0);
  h.changeReduced(true);
  assert.equal(h.ctx.__test.motionOff(), true);
  assert.equal(h.a.classList.contains('blink'), false);
  assert.equal(h.a.style.getPropertyValue('--gx'), '0.0');
  assert.equal(h.a.getAttribute('data-e'), 'neutral');
  assert.ok(![...h.timers.values()].some((t) => t.delay === 40000));
  h.changeReduced(false);
  assert.equal(h.ctx.__test.motionOff(), false);
  assert.ok([...h.timers.values()].some((t) => t.delay === 40000));
});

test('activity also wakes sleeping mascots that went off-screen', () => {
  const h = harness();
  h.enter([{ target: h.a, isIntersecting: true }, { target: h.b, isIntersecting: false }]);
  h.ctx.__test.emote(h.ctx.__test.states.get(h.a), 'sleep', 0);
  h.ctx.__test.emote(h.ctx.__test.states.get(h.b), 'sleep', 0);
  h.advance(500); h.ctx.__test.activity();
  assert.equal(h.a.getAttribute('data-e'), 'surprised');
  assert.equal(h.b.getAttribute('data-e'), 'neutral');
});

test('no-results retains its contextual expression during idle and sleep while neutral faces still react', () => {
  // 0.82 would trigger joy in the neutral idle loop. A confused empty-state
  // face must remain confused instead of randomly becoming cheerful.
  const h = harness({ random: () => 0.82 });
  const neutral = h.ctx.__test.states.get(h.a);
  const confused = h.ctx.__test.states.get(h.b);
  confused.base = 'confused'; confused.cur = 'confused'; h.b.setAttribute('data-e', 'confused');
  h.enter([{ target: h.a, isIntersecting: true }, { target: h.b, isIntersecting: true }]);
  const idleTimers = [...h.timers.entries()].filter(([, t]) => t.delay >= 1800 && t.delay < 4400);
  assert.equal(idleTimers.length, 2);
  idleTimers.forEach(([id, t]) => { h.timers.delete(id); t.fn(); });
  assert.equal(neutral.cur, 'joy');
  assert.equal(confused.cur, 'confused');
  const sleepTimer = [...h.timers.entries()].find(([, t]) => t.delay === 40000);
  assert.ok(sleepTimer);
  h.timers.delete(sleepTimer[0]); sleepTimer[1].fn();
  assert.equal(neutral.cur, 'sleep');
  assert.equal(confused.cur, 'confused');
  assert.equal(h.b.getAttribute('data-e'), 'confused');
});

test('decorative mascot still starts without IntersectionObserver support', () => {
  const h = harness({ ioSupported: false });
  assert.equal(h.a.dataset.vis, '1');
  assert.equal(h.b.dataset.vis, '1');
  assert.equal(h.ctx.__test.states.size, 2);
});

test('explore pagination does not match the router body on unrelated clicks', () => {
  const src = read('web/assets/js/pages/explore.js');
  assert.match(src, /on\(document, 'click', '#pager button\[data-page\]'/);
  assert.doesNotMatch(src, /on\(document, 'click', '\[data-page\]'/);
  assert.match(src, /setAttribute\('aria-busy', 'true'\)/);
  assert.match(src, /setAttribute\('aria-busy', 'false'\)/);
});

test('pause control is absent from all layouts; system reduced motion remains supported', () => {
  for (const file of ['web/layouts/_header.html', 'web/layouts/_footer.html', 'web/layouts/auth.html', 'web/layouts/admin.html']) {
    assert.doesNotMatch(read(file), /data-mascot-toggle|mascot-motion-toggle|Pause mascot motion/i, file);
  }
  const css = read('web/assets/css/mascot.css');
  const life = read('web/assets/js/lib/mascot-life.js');
  assert.doesNotMatch(css, /mascot-paused|mascot-motion-toggle/);
  assert.doesNotMatch(life, /data-mascot-toggle|pui-mascot-paused|syncControls/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(life, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
});
