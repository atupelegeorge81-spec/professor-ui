'use strict';
// Regression tests for the touch layer's event lifecycle and its integration
// with the existing motion, keyboard and glass styling. Real touch hit-testing
// and rendered animations are also exercised in a browser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (name) => readFileSync(path.join(root, name), 'utf8');
const source = read('web/assets/js/touch.js');

function harness() {
  const handlers = new Map();
  const windowEvents = [];
  const timers = new Map();
  let now = 100, nextTimer = 1;
  class Element {
    constructor({ disabled = false, nav = false } = {}) {
      this.disabled = disabled; this.nav = nav; this.isConnected = true;
      this.attributes = new Map(); this.styles = {};
      this.style = { setProperty: (k, v) => { this.styles[k] = v; } };
    }
    closest(selector) { return selector === 'fieldset:disabled' ? null : this; }
    matches() { return this.nav; }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    hasAttribute(k) { return this.attributes.has(k); }
    setAttribute(k, v) { this.attributes.set(k, v); }
    removeAttribute(k) { this.attributes.delete(k); }
    getBoundingClientRect() { return { left: 10, top: 20, width: 200, height: 50 }; }
  }
  const document = {
    documentElement: { classList: { toggle() {} } },
    addEventListener(type, fn) { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(fn); },
  };
  const context = {
    document, Element,
    window: { dispatchEvent: (e) => windowEvents.push(e.type) },
    Event: class { constructor(type) { this.type = type; } },
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    performance: { now: () => now },
    setTimeout(fn, delay) { const id = nextTimer++; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    addEventListener() {},
  };
  vm.runInNewContext(source, context, { filename: 'touch.js' });
  return {
    Element, windowEvents, timers,
    emit: (type, event = {}) => (handlers.get(type) || []).forEach((fn) => fn(event)),
    advance(ms) { now += ms; },
    flush() { const jobs = [...timers.values()]; timers.clear(); jobs.forEach((j) => j.fn()); },
  };
}

function down(h, el, x = 12, y = 45) {
  h.emit('pointerdown', { button: 0, isPrimary: true, target: el, clientX: x, clientY: y });
}

test('press feedback uses the contact point and keeps fast taps visible briefly', () => {
  const h = harness(), el = new h.Element();
  down(h, el);
  assert.equal(el.styles['--rx'], '2.0px');
  assert.equal(el.styles['--ry'], '25.0px');
  assert.equal(el.hasAttribute('data-pressed'), true);
  h.advance(10); h.emit('pointerup');
  assert.equal([...h.timers.values()][0].delay, 140);
  assert.equal(el.hasAttribute('data-pressed'), true);
  h.flush(); assert.equal(el.hasAttribute('data-pressed'), false);
});

test('disabled controls are not marked and a new press cancels an old release', () => {
  const h = harness(), disabled = new h.Element({ disabled: true }), el = new h.Element();
  down(h, disabled); assert.equal(disabled.hasAttribute('data-pressed'), false);
  down(h, el); h.emit('pointerup'); assert.equal(h.timers.size, 1);
  down(h, el); assert.equal(h.timers.size, 0);
  assert.equal(el.hasAttribute('data-pressed'), true);
  h.emit('pointercancel'); h.flush(); assert.equal(el.hasAttribute('data-pressed'), false);
});

test('a released tab remeasures its pill without faking a viewport resize', () => {
  const h = harness(), tab = new h.Element({ nav: true });
  down(h, tab);
  h.emit('transitionend', { target: tab, propertyName: 'transform' });
  assert.equal(h.windowEvents.length, 0);
  h.emit('pointerup'); h.flush();
  h.emit('transitionend', { target: tab, propertyName: 'opacity' });
  assert.equal(h.windowEvents.length, 0);
  h.emit('transitionend', { target: tab, propertyName: 'transform' });
  assert.deepEqual(h.windowEvents, ['pui:tabs-release']);
  assert.doesNotMatch(source, /dispatchEvent\(new Event\('resize'\)\)/);
  assert.match(read('web/assets/js/lib/motion.js'), /addEventListener\('pui:tabs-release',\s*\(\) => navs\.forEach\(queue\)/);
});

test('touch styling preserves edge hit targets, gradient avatars and card reveals', () => {
  const css = read('web/assets/css/touch.css');
  const glass = read('web/assets/css/glass.css');
  const head = read('web/layouts/_head.html');
  assert.match(css, /transform-origin:\s*var\(--rx,\s*50%\)\s+var\(--ry,\s*50%\)/);
  assert.match(css, /\.avatar,\s*summary[^}]*background-image:\s*var\(--press-img\),\s*var\(--img,\s*none\)/);
  assert.match(glass, /\.avatar\s*\{[^}]*--img:\s*linear-gradient/);
  assert.match(glass, /@media\s*\(max-width:\s*1120px\)[\s\S]*?\.nav\s*\{\s*display:\s*none/);
  assert.match(glass, /@media\s*\(max-width:\s*640px\)[\s\S]*?\.site-header\s+\.brand\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.acard,\s*\.ccard\s*\{[^}]*opacity\s+440ms/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(head, /touch\.css\?v=20261104-googlecancel1/);
  assert.match(head, /touch\.js\?v=20261104-googlecancel1/);
  assert.match(head, /glass\.css\?v=20261104-googlecancel1/);
});
