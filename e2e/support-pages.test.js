'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { makeApp } = require('../tests/helpers/harness');
const { SUPPORT_EMAIL, ensureSupportEmail } = require('../server/services/support');

let app;
let browser;

before(async () => {
  app = await makeApp();
  await ensureSupportEmail(app);
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await app?.close();
});

test('configured Help contact and replacement legal pages render on mobile without script errors or overflow', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(`${app.base}/help`);
    const mail = page.locator('#mail');
    await page.waitForFunction((email) => document.querySelector('#mail')?.getAttribute('href') === `mailto:${email}`, SUPPORT_EMAIL);
    assert.equal(await mail.getAttribute('aria-disabled'), null);
    assert.equal(await page.locator('#mail-note').textContent(), SUPPORT_EMAIL);
    assert.ok((await mail.getAttribute('class')).includes('btn-primary'));
    assert.notEqual(await mail.evaluate((el) => getComputedStyle(el).pointerEvents), 'none');

    for (const route of ['/help', '/privacy', '/terms']) {
      await page.goto(`${app.base}${route}`);
      await page.locator('main h1').waitFor();
      assert.ok((await page.locator('main').innerText()).includes(SUPPORT_EMAIL), route);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${route} horizontal overflow`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
