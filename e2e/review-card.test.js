'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { makeApp, newMember, newAdmin, adminCreateAsset } = require('../tests/helpers/harness');

test('stars-only reviews collapse behind Edit your review and info counts stay exact', async () => {
  const app = await makeApp();
  const browser = await chromium.launch();
  let context;
  try {
    const admin = await newAdmin(app);
    const { asset } = await adminCreateAsset(admin, { title: 'Optional Review Flow', isFree: true, price: 0 });
    const member = await newMember(app, { name: 'Review Tester' });
    assert.equal((await member.c.post(`/api/assets/${asset.slug}/claim`)).status, 200);
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(`${app.base}/login`);
    await page.fill('#email', member.email);
    await page.fill('#pw', member.password);
    await page.click('#f button[type="submit"]');
    await page.waitForURL(/\/dashboard/);
    await page.goto(`${app.base}/asset/${asset.slug}#reviews`);
    await page.locator('#review-form').waitFor({ state: 'visible' });
    assert.match(await page.locator('label[for="rb"]').textContent(), /\(optional\)/);
    assert.equal(await page.locator('#rb').getAttribute('minlength'), null);

    // Post a rating with no comment at all.
    await page.locator('label[for="r5"]').click();
    assert.equal(await page.locator('#rb').inputValue(), '');
    await page.locator('#review-form button[type="submit"]').click();
    await page.locator('#edit-review').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#review-form').isHidden(), true, 'editor closes after posting');
    assert.equal(await page.locator('#edit-review').textContent(), 'Edit your review');
    assert.equal(await page.locator('#edit-review').evaluate((b) => getComputedStyle(b).textDecorationLine), 'underline');
    assert.equal(await page.locator('.rev-list .rev p').count(), 0, 'no empty comment paragraph');

    const infoRows = async () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.buy .kv > div')].map((row) => [row.querySelector('dt').textContent, row.querySelector('dd').textContent.trim()])));
    let rows = await infoRows();
    assert.equal(rows.Downloads, '0');
    assert.equal(rows.Reviews, '1');
    assert.equal(rows.Members, undefined);
    const reviewStars = await page.evaluate(() => [...document.querySelectorAll('.buy .kv > div')].find((row) => row.querySelector('dt').textContent === 'Reviews').querySelectorAll('svg').length);
    assert.equal(reviewStars, 1, 'one star beside the exact review count');

    await page.locator('#edit-review').click();
    assert.equal(await page.locator('#review-form').isVisible(), true);
    assert.equal(await page.locator('#edit-review').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#r5').isChecked(), true, 'existing rating is ready to edit');
    await page.locator('label[for="r2"]').click();
    await page.fill('#rb', 'Cool');
    await page.locator('#review-form button[type="submit"]').click();
    await page.locator('.rev-list .rev p').waitFor({ state: 'visible' });
    await page.locator('#edit-review').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#review-form').isHidden(), true, 'editor closes again after update');
    assert.equal(await page.locator('.rev-list .rev p').textContent(), 'Cool');
    assert.equal(await page.locator('.rev-avg').textContent(), '2.0');

    // A real isolated download increments the same public count shown in the card.
    const download = await context.request.get(`${app.base}/api/assets/${asset.slug}/download`);
    assert.equal(download.status(), 200);
    await page.reload();
    await page.locator('#edit-review').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#review-form').isHidden(), true);
    rows = await infoRows();
    assert.equal(rows.Downloads, '1');
    assert.equal(rows.Reviews, '1', 'updating one review does not duplicate it');
    assert.deepEqual(errors, []);
  } finally {
    await context?.close();
    await browser.close();
    await app.close();
  }
});
