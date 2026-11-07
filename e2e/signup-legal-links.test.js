'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { makeApp } = require('../tests/helpers/harness');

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

const viewports = [
  { name: 'desktop', width: 1280, height: 900, hasTouch: false, isMobile: false },
  { name: 'mobile', width: 390, height: 844, hasTouch: true, isMobile: true },
];

for (const viewport of viewports) {
  test(`signup consent links read as links on ${viewport.name}`, async () => {
    const context = await browser.newContext(viewport);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(`${app.base}/signup`);
      const links = page.locator('.check a.legal-link');
      assert.equal(await links.count(), 2);

      for (const href of ['/terms', '/privacy']) {
        const link = page.locator(`.check a.legal-link[href="${href}"]`);
        assert.equal(await link.count(), 1);
        const styles = await link.evaluate((el) => {
          const s = getComputedStyle(el);
          const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
          return {
            color: s.color,
            decoration: s.textDecorationLine,
            decorationColor: s.textDecorationColor,
            weight: Number(s.fontWeight),
            bodyColor: getComputedStyle(el.closest('.check')).color,
            accent,
          };
        });
        assert.equal(styles.decoration, 'underline', `${href} is not underlined`);
        assert.ok(styles.weight >= 600, `${href} is not bold enough`);
        assert.notEqual(styles.color, styles.bodyColor, `${href} blends into the consent text`);
      }

      const fit = await page.locator('.check').evaluate((el) => {
        const box = el.getBoundingClientRect();
        return { right: box.right, width: box.width, scroll: document.documentElement.scrollWidth, inner: window.innerWidth };
      });
      assert.ok(fit.right <= fit.inner + 1, 'consent line overflows the viewport');
      assert.ok(fit.scroll <= fit.inner + 1, 'signup page has horizontal overflow');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}
