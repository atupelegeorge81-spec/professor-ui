'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { makeApp, newAdmin, adminCreateAsset } = require('../tests/helpers/harness');

test('code file tabs respond before delayed requests and revisit cached files instantly', async () => {
  const app = await makeApp();
  const browser = await chromium.launch();
  try {
    const admin = await newAdmin(app);
    const { asset } = await adminCreateAsset(admin, { title: 'Fast File Tabs', isFree: true, price: 0 });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(`${app.base}/login`);
    await page.fill('#email', app.config.admin.email);
    await page.fill('#pw', app.config.admin.password);
    await page.click('#f button[type="submit"]');
    await page.waitForURL(/\/dashboard/);
    await page.goto(`${app.base}/asset/${asset.slug}#code`);
    await page.locator('.viewer [data-file="LICENSE.txt"]').waitFor();
    await page.evaluate(() => { window.originalViewer = document.querySelector('.viewer'); });

    let fileRequests = 0;
    await page.route('**/api/assets/*/code?file=*', async (route) => {
      fileRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.continue();
    });

    await page.evaluate(() => document.querySelector('[data-file="LICENSE.txt"]').click());
    const immediate = await page.evaluate(() => ({
      selected: document.querySelector('.viewer [data-file][aria-current="true"]')?.dataset.file,
      busy: document.querySelector('.viewer pre').getAttribute('aria-busy'),
      text: document.querySelector('.viewer pre code').textContent,
      sameViewer: window.originalViewer === document.querySelector('.viewer'),
    }));
    assert.equal(immediate.selected, 'LICENSE.txt', 'selection is painted before the response');
    assert.equal(immediate.busy, 'true');
    assert.match(immediate.text, /^Loading LICENSE\.txt/);
    assert.equal(immediate.sameViewer, true, 'the viewer and file strip are not replaced');
    await page.waitForFunction(() => !document.querySelector('.viewer pre').hasAttribute('aria-busy'));
    assert.match(await page.locator('.viewer pre code').textContent(), /MIT/);
    assert.equal(await page.evaluate(() => window.originalViewer === document.querySelector('.viewer')), true);

    await page.evaluate(() => document.querySelector('[data-file="README.md"]').click());
    assert.equal(await page.locator('[data-file="README.md"]').getAttribute('aria-current'), 'true');
    assert.equal(await page.locator('.viewer pre').getAttribute('aria-busy'), 'true');
    await page.waitForFunction(() => !document.querySelector('.viewer pre').hasAttribute('aria-busy'));
    assert.equal(fileRequests, 2);

    const scroll = await page.evaluate(() => {
      const strip = document.querySelector('.viewer .files');
      strip.scrollLeft = 80;
      return strip.scrollLeft;
    });
    // A real mobile tap on an already viewed file must use the in-memory cache.
    await page.tap('[data-file="LICENSE.txt"]');
    assert.equal(await page.locator('[data-file="LICENSE.txt"]').getAttribute('aria-current'), 'true');
    assert.match(await page.locator('.viewer pre code').textContent(), /MIT/);
    assert.equal(await page.locator('.viewer pre').getAttribute('aria-busy'), null);
    assert.equal(fileRequests, 2, 'no third request for a cached file');
    assert.equal(await page.locator('.viewer .files').evaluate((strip) => strip.scrollLeft), scroll, 'file-strip scroll is preserved');
    assert.equal(await page.evaluate(() => window.originalViewer === document.querySelector('.viewer')), true);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    await app.close();
  }
});
