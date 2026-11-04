'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

test('password visibility uses the selected matching outline icons', () => {
  const icons = read('web/assets/js/lib/icons.js');
  assert.match(icons, /eye: '<path d="M2 12s3\.5-7 10-7 10 7 10 7-3\.5 7-10 7S2 12 2 12z"\/><circle/);
  assert.match(icons, /eyeOff: '<path d="m3 3 18 18M10\.6 5\.2/);
  assert.match(icons, /stroke-width="1\.9"/);
});

test('shared enhancer preserves the native input and exposes an accessible button', () => {
  const js = read('web/assets/js/lib/password-field.js');
  assert.match(js, /button\.type = 'button'/);
  assert.match(js, /aria-pressed/);
  assert.match(js, /aria-controls/);
  assert.match(js, /Show.*Hide|visible \? 'Hide' : 'Show'/);
  assert.match(js, /input\.before\(wrapper\)/);
  assert.match(js, /wrapper\.append\(input, button\)/);
  assert.match(js, /setSelectionRange\(start, end\)/);
  assert.match(js, /input\.form\?\.addEventListener\('submit'/);
  assert.doesNotMatch(js, /cloneNode|outerHTML\s*=|createElement\(['"]input/);
});

test('static and dynamically inserted password fields share one scoped enhancer', () => {
  const boot = read('web/assets/js/lib/boot.js');
  const js = read('web/assets/js/lib/password-field.js');
  assert.match(boot, /watchPasswordFields\(page, scope\)/);
  assert.match(js, /new MutationObserver/);
  assert.match(js, /observer\.observe\(root, \{ childList: true, subtree: true \}\)/);
  assert.match(js, /scope\?\.signal\.addEventListener\('abort', stop/);
  const admin = read('web/assets/js/pages/admin.js');
  assert.match(admin, /data-password-toggle-label="secret key"/);
  assert.match(admin, /data-password-toggle-label="webhook secret"/);
});

test('forgot password link has the same underline treatment as auth switch links', () => {
  const login = read('web/pages/login.html');
  const css = read('web/assets/css/base.css');
  assert.match(login, /href="\/forgot-password" style="color:var\(--accent\);text-decoration:underline;text-underline-offset:3px">Forgot password\?<\/a>/);
  assert.match(css, /p a, \.prose a \{[^}]*text-decoration: underline; text-underline-offset: 3px;/);
});

test('toggle has a 44px mobile target, input clearance and visible keyboard focus', () => {
  const css = read('web/assets/css/base.css');
  assert.match(css, /\.password-field > \.input \{ padding-right: 58px; \}/);
  assert.match(css, /\.password-toggle\s*\{[^}]*width: 44px; height: 44px;/);
  assert.match(css, /\.password-toggle\s*\{[^}]*top: 50%; right: 3px; margin-top: -22px;/);
  assert.match(css, /\.password-toggle:focus-visible \{ outline: 2px solid var\(--focus\);/);
  assert.match(css, /\.password-toggle\[aria-pressed="true"\] \.pw-eye-off \{ display: block; \}/);
});
