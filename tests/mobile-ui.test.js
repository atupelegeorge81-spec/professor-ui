'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

test('dashboard search has a single visible pill focus ring', () => {
  const css = read('web/assets/css/components.css');
  assert.match(css, /\.searchbar:focus-within\s*\{[^}]*box-shadow:\s*0 0 0 2px var\(--accent\)/);
  assert.match(css, /\.searchbar input\.input:focus\s*\{[^}]*background:\s*transparent;\s*box-shadow:\s*none/);
  assert.match(css, /\.dash-head \.searchbar\.sm\s*\{\s*width:\s*100%/);
});

test('mobile header pill keeps balanced space away from the screen edges', () => {
  const css = read('web/assets/css/glass.css');
  assert.match(css, /@media\s*\(max-width:\s*1120px\)[\s\S]*?\.site-header \.bar\s*\{[^}]*width:\s*calc\(100% - clamp\(24px,\s*8vw,\s*32px\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*640px\)[\s\S]*?\.site-header \.brand\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css, /@media\s*\(max-width:\s*350px\)[\s\S]*?\.site-header \.brand\s*\{[^}]*font-size:\s*17px/);
  assert.match(css, /@media\s*\(max-width:\s*350px\)[\s\S]*?\.site-header \.header-actions \.btn\s*\{[^}]*padding-inline:\s*8px/);
});

test('dashboard tab scrollbar is hidden without disabling overflow', () => {
  const css = read('web/assets/css/components.css');
  assert.match(css, /\.tabs\s*\{[^}]*overflow:\s*auto/);
  assert.match(css, /\.dash-tabs\s*\{[^}]*scrollbar-width:\s*none/);
  assert.match(css, /\.dash-tabs::-webkit-scrollbar\s*\{[^}]*display:\s*none/);
  const head = read('web/layouts/_head.html');
  assert.match(head, /components\.css\?v=20261102-mobile2/);
  assert.match(head, /mobile-tabs\.js\?v=20261104-googlecancel1/);
  assert.match(css, /\.tabs \[aria-current="page"\]:hover[^}]*color:\s*#000/);
});

test('active mobile dashboard tab is revealed after soft navigation, without moving the page', () => {
  const handlers = {};
  let itemRect = { left: 250, right: 330 };
  let calls = [];
  const link = { dataset: { k: 'settings' }, getBoundingClientRect: () => itemRect };
  const nav = {
    clientWidth: 200,
    scrollLeft: 0,
    querySelectorAll: () => [link],
    getBoundingClientRect: () => ({ left: 10, right: 210 }),
    scrollTo: (options) => { calls.push(options); nav.scrollLeft = options.left; },
  };
  const document = {
    readyState: 'complete',
    body: { dataset: { dash: 'settings' } },
    querySelector: () => nav,
    addEventListener: (name, callback) => { handlers[name] = callback; },
  };
  const window = { innerWidth: 393, addEventListener: (name, callback) => { handlers[`window:${name}`] = callback; } };
  vm.runInNewContext(read('web/assets/js/mobile-tabs.js'), {
    document, window,
    requestAnimationFrame: (fn) => fn(),
    getComputedStyle: () => ({ paddingLeft: '5px' }),
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].left, 125);
  assert.equal(calls[0].behavior, 'instant');
  assert.equal(typeof handlers['pui:navigated'], 'function');

  itemRect = { left: 25, right: 100 };
  handlers['pui:navigated']();
  assert.equal(calls.length, 1, 'already visible tab does not move');

  itemRect = { left: -10, right: 70 };
  handlers['pui:navigated']();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].left, 100, 'left-clipped tab scrolls back into view');

  // A height-only resize, browser chrome animation, or same-width synthetic
  // resize must never pull a manually swiped strip back to the active item.
  nav.scrollLeft = 220; itemRect = { left: -90, right: -10 };
  handlers['window:resize']();
  assert.equal(calls.length, 2, 'same-width resize does not undo a manual swipe');
  assert.equal(nav.scrollLeft, 220);

  window.innerWidth = 360;
  handlers['window:resize']();
  assert.equal(calls.length, 3, 'real width change reveals the active item');
  assert.equal(calls[2].left, 115);

  nav.clientWidth = 0; window.innerWidth = 1100;
  handlers['window:resize']();
  assert.equal(calls.length, 3, 'hidden desktop tabs are ignored');
});
