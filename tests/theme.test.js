'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');

describe('Theme switch (dark / light)', () => {
  it('applies the saved theme before first paint: theme.js is a plain blocking script in <head>, after the theme-color meta', () => {
    const head = read('layouts/_head.html');
    const tag = head.match(/<script src="\/assets\/js\/theme\.js\?v=[^"]+"([^>]*)><\/script>/);
    assert.ok(tag, 'theme.js script tag'); assert.equal(/defer|async|type="module"/.test(tag[1]), false);
    assert.ok(head.indexOf('name="theme-color"') < head.indexOf('theme.js'));
    assert.match(head, /css\/theme\.css\?v=/);
  });
  it('puts one icon button in the header pill, left of the account area, on the main layout and the auth layout', () => {
    const main = read('layouts/_header.html'); const auth = read('layouts/auth.html');
    assert.ok(main.indexOf('id="theme-btn"') > main.indexOf('class="header-actions"') && main.indexOf('id="theme-btn"') < main.indexOf('id="hdr-actions"'));
    assert.ok(auth.indexOf('id="theme-btn"') > auth.indexOf('class="header-actions"') && auth.indexOf('id="theme-btn"') < auth.indexOf('Browse the library'));
    for (const html of [main, auth]) { assert.match(html, /aria-label="Switch to light theme"/); assert.match(html, /class="i-sun"/); assert.match(html, /class="i-moon"/); }
  });
  it('keeps the choice in localStorage safely and respects reduced motion', () => {
    const js = read('assets/js/theme.js');
    assert.match(js, /try \{[^}]*localStorage\.getItem/); assert.match(js, /try \{[^}]*localStorage\.setItem/); assert.match(js, /prefers-reduced-motion/);
  });
  it('light theme defines tokens and the dark theme is not redefined', () => {
    const css = read('assets/css/theme.css');
    assert.match(css, /:root\[data-theme="light"\]\s*\{[^}]*--text: #1d1a12/);
    assert.equal(/:root\s*\{[^}]*--bg:/.test(css), false);
  });
  it('centers the sun and moon without rotating their resting icon transforms', () => {
    const css = read('assets/css/theme.css');
    assert.match(css, /\.theme-btn \.ti \{[^}]*display: grid;[^}]*place-items: center;/);
    assert.match(css, /\.theme-btn svg \{[^}]*top: 50%; left: 50%;[^}]*transform: translate\(-50%, -50%\)/);
    const buttonRules = css.split('\n').filter((line) => line.includes('.theme-btn'));
    assert.equal(buttonRules.some((line) => line.includes('rotate(')), false);
    for (const layout of ['layouts/_header.html', 'layouts/auth.html']) {
      assert.match(read(layout), /class="i-moon"[^>]*><path d="M21 12\.79A9 9 0 1 1 11\.21 3 7 7 0 0 0 21 12\.79Z"/);
    }
  });
});
