'use strict';

// Browser regressions for the native show/hide control. Only disposable test
// values are used; the app runs on an isolated in-memory database.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { makeApp, newMember, newAdmin } = require('../tests/helpers/harness');

let app;
let browser;

before(async () => {
  app = await makeApp();
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await app?.close();
});

async function fixture(options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page, errors };
}

async function visibleState(page, id) {
  return page.evaluate((inputId) => {
    const input = document.getElementById(inputId);
    const button = document.querySelector(`.password-toggle[aria-controls="${inputId}"]`);
    return {
      type: input.type,
      pressed: button.getAttribute('aria-pressed'),
      label: button.getAttribute('aria-label'),
      open: getComputedStyle(button.querySelector('.pw-eye-open')).display,
      off: getComputedStyle(button.querySelector('.pw-eye-off')).display,
    };
  }, id);
}

test('minimal outline control preserves input, caret, keyboard use, submission and mobile layout', async () => {
  const { context, page, errors } = await fixture();
  try {
    await page.goto(`${app.base}/login`);
    const toggle = page.locator('.password-toggle[aria-controls="pw"]');
    await toggle.waitFor();
    const initial = await page.evaluate(() => {
      const input = document.querySelector('#pw');
      const button = document.querySelector('.password-toggle');
      const rect = button.getBoundingClientRect();
      window.originalPasswordInput = input;
      return {
        buttonType: button.type,
        label: button.getAttribute('aria-label'),
        pressed: button.getAttribute('aria-pressed'),
        controls: button.getAttribute('aria-controls'),
        width: rect.width,
        height: rect.height,
        name: input.name,
        autocomplete: input.autocomplete,
        required: input.required,
      };
    });
    assert.equal(initial.buttonType, 'button');
    assert.equal(initial.label, 'Show password');
    assert.equal(initial.pressed, 'false');
    assert.equal(initial.controls, 'pw');
    assert.ok(initial.width >= 44 && initial.height >= 44);
    assert.equal(initial.name, 'password');
    assert.equal(initial.autocomplete, 'current-password');
    assert.equal(initial.required, true);

    await page.fill('#pw', 'Disposable-Browser-Value-9');
    await page.evaluate(() => {
      const input = document.querySelector('#pw');
      input.focus();
      input.setSelectionRange(4, 11);
    });
    await toggle.click();
    assert.deepEqual(await visibleState(page, 'pw'), { type: 'text', pressed: 'true', label: 'Hide password', open: 'none', off: 'block' });
    const centreDelta = await page.evaluate(() => {
      const input = document.querySelector('#pw').getBoundingClientRect();
      const button = document.querySelector('.password-toggle').getBoundingClientRect();
      return Math.abs((input.top + input.height / 2) - (button.top + button.height / 2));
    });
    assert.ok(centreDelta < 1.5, `press scaling keeps the toggle centred (delta ${centreDelta})`);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    const preserved = await page.evaluate(() => ({
      same: window.originalPasswordInput === document.querySelector('#pw'),
      focused: document.activeElement === document.querySelector('#pw'),
      start: document.querySelector('#pw').selectionStart,
      end: document.querySelector('#pw').selectionEnd,
      value: document.querySelector('#pw').value,
      name: document.querySelector('#pw').name,
      autocomplete: document.querySelector('#pw').autocomplete,
    }));
    assert.equal(preserved.same, true, 'the original native input is retained');
    assert.equal(preserved.focused, true);
    assert.equal(preserved.start, 4);
    assert.equal(preserved.end, 11);
    assert.equal(preserved.value, 'Disposable-Browser-Value-9');
    assert.equal(preserved.name, 'password');
    assert.equal(preserved.autocomplete, 'current-password');

    // Tabbing from the input gives the real button a visible focus ring.
    await page.keyboard.press('Tab');
    assert.equal(await toggle.evaluate((button) => document.activeElement === button), true);
    const outline = await toggle.evaluate((button) => ({ style: getComputedStyle(button).outlineStyle, width: getComputedStyle(button).outlineWidth }));
    assert.equal(outline.style, 'solid');
    assert.equal(outline.width, '2px');
    await page.keyboard.press('Space');
    assert.equal((await visibleState(page, 'pw')).type, 'password');
    await page.keyboard.press('Enter');
    assert.equal((await visibleState(page, 'pw')).type, 'text');

    const darkColor = await toggle.evaluate((button) => getComputedStyle(button).color);
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    const lightColor = await toggle.evaluate((button) => getComputedStyle(button).color);
    assert.notEqual(lightColor, darkColor, 'the control follows the light theme');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no mobile horizontal overflow');

    // Stop the test request, but inspect the real native FormData at submit.
    await page.evaluate(() => {
      window.submittedPassword = null;
      document.querySelector('#f').addEventListener('submit', (event) => {
        event.preventDefault();
        window.submittedPassword = new FormData(event.target).get('password');
      }, { once: true });
    });
    await page.click('#f button[type="submit"]');
    assert.equal(await page.evaluate(() => window.submittedPassword), 'Disposable-Browser-Value-9');
    assert.equal((await visibleState(page, 'pw')).type, 'password', 'submission conceals the value again');

    for (const [route, count] of [['/signup', 1], ['/reset-password?token=browser-test', 2]]) {
      await page.goto(app.base + route);
      await page.locator('.password-toggle').first().waitFor();
      assert.equal(await page.locator('.password-toggle').count(), count, route);
    }
    await page.locator('.password-toggle[aria-controls="pw2"]').click();
    assert.equal((await visibleState(page, 'pw2')).type, 'text');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('soft-routed member settings and the delete dialog enhance dynamic fields', async () => {
  const member = await newMember(app, { password: 'Member-Test-Pass-9' });
  const { context, page, errors } = await fixture();
  try {
    await page.goto(`${app.base}/login`);
    await page.fill('#email', member.email);
    await page.fill('#pw', member.password);
    await page.locator('.password-toggle[aria-controls="pw"]').click();
    await page.click('#f button[type="submit"]');
    await page.waitForURL(/\/dashboard/);

    await page.locator('.dash-tabs a[href="/dashboard/settings"]').click();
    await page.waitForURL(/\/dashboard\/settings/);
    await page.locator('.password-toggle[aria-controls="cur"]').waitFor();
    assert.equal(await page.locator('.password-toggle').count(), 2);
    await page.fill('#cur', member.password);
    await page.fill('#nw', 'Next-Test-Pass-10');
    await page.locator('.password-toggle[aria-controls="cur"]').click();
    await page.locator('.password-toggle[aria-controls="nw"]').click();
    assert.equal((await visibleState(page, 'cur')).type, 'text');
    assert.equal((await visibleState(page, 'nw')).type, 'text');

    await page.click('#del');
    await page.locator('.password-toggle[aria-controls="dp"]').waitFor();
    await page.fill('#dp', member.password);
    await page.locator('.password-toggle[aria-controls="dp"]').click();
    assert.equal((await visibleState(page, 'dp')).type, 'text');
    assert.equal(await page.locator('#dp').getAttribute('autocomplete'), 'current-password');
    await page.locator('dialog button[value="no"]').click();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('dynamically rendered admin secrets get specific accessible names', async () => {
  await newAdmin(app);
  const { context, page, errors } = await fixture({ viewport: { width: 1100, height: 850 } });
  try {
    await page.goto(`${app.base}/login`);
    await page.fill('#email', app.config.admin.email);
    await page.fill('#pw', app.config.admin.password);
    await page.click('#f button[type="submit"]');
    await page.waitForURL(/\/dashboard/);
    await page.goto(`${app.base}/admin/settings`);
    await page.locator('.password-toggle[aria-controls="sk"]').waitFor();
    assert.equal(await page.locator('.password-toggle[aria-controls="sk"]').getAttribute('aria-label'), 'Show secret key');
    assert.equal(await page.locator('.password-toggle[aria-controls="wk"]').getAttribute('aria-label'), 'Show webhook secret');
    await page.fill('#sk', 'Disposable-Secret-Test');
    await page.locator('.password-toggle[aria-controls="sk"]').click();
    assert.equal((await visibleState(page, 'sk')).label, 'Hide secret key');
    assert.equal((await visibleState(page, 'sk')).type, 'text');
    assert.equal(await page.locator('#sk').inputValue(), 'Disposable-Secret-Test');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
