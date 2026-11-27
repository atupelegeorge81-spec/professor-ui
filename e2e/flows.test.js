'use strict';
// Real-browser flows against the running app (Playwright + Chromium). Starts its own seeded server on a fresh database.
//   npm run test:e2e
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { createZip } = require('../server/util/zip');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4700 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const stamp = Date.now().toString(36);
const me = { name: 'Zawadi Test', email: `zawadi.${stamp}@example.com`, password: 'Correct-Horse-9' };
let server; let ctx; let browser; let tmp; let member; // member = browser context of the new user
const newPassword = 'Another-Pass-77';

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pui-e2e-'));
  await new Promise((resolve, reject) => {
    // The shipped default is PAID_ENABLED=0. This file exercises that default, so
    // the paid code paths (kept, but switched off) are asserted to be closed.
    server = spawn(process.execPath, ['scripts/serve-dev.js', String(PORT)], { cwd: ROOT, env: { ...process.env, PUI_SHOT_DIR: path.join(tmp, 'data'), PUI_RESEED: '1', PAID_ENABLED: '0' } });
    let buf = '';
    server.stdout.on('data', (d) => { buf += d; const m = /CONTEXT (.*)\n/.exec(buf); if (m && !ctx) { ctx = JSON.parse(m[1]); resolve(); } });
    server.on('exit', (c) => { if (!ctx) reject(new Error(`server exited ${c}`)); });
    setTimeout(() => reject(new Error('server did not start in 90s')), 90000).unref();
  });
  browser = await chromium.launch();
  member = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
});
after(async () => { await browser?.close(); server?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** Newest 6 digit code the dev mailbox holds for an address (the same data the /dev/mailbox page shows). */
async function codeFor(request, email, afterId = '') {
  for (let i = 0; i < 20; i++) {
    const r = await request.get(`${BASE}/api/dev/mailbox`); const { messages } = await r.json();
    const m = messages.find((x) => x.to.toLowerCase() === email.toLowerCase() && x.id !== afterId);
    if (m) { const c = /\b(\d{6})\b/.exec(m.text); if (c) return { code: c[1], id: m.id }; }
    await new Promise((r2) => setTimeout(r2, 300));
  }
  throw new Error(`no code for ${email}`);
}
async function download(page, clickSel) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click(clickSel)]);
  const file = path.join(tmp, `${Date.now()}-${dl.suggestedFilename()}`); await dl.saveAs(file);
  const buf = fs.readFileSync(file); assert.equal(buf.slice(0, 2).toString(), 'PK', 'the download is a ZIP'); assert.ok(buf.length > 100);
  return dl.suggestedFilename();
}

test('sign up, confirm the email code from the dev mailbox, land in the dashboard', async () => {
  const page = await member.newPage();
  await page.goto(`${BASE}/signup`);
  assert.equal(await page.locator('input[name=course], #course').count(), 0, 'sign up has no course field');
  await page.fill('#name', me.name); await page.fill('#email', me.email); await page.fill('#pw', me.password); await page.check('#terms');
  await page.click('button[type=submit]');
  await page.waitForURL(/\/verify-email/);
  // read the code on the real /dev/mailbox page
  const box = await member.newPage(); await box.goto(`${BASE}/dev/mailbox`);
  await box.waitForSelector('#bc', { timeout: 10000 });
  const code = (await box.textContent('#bc')).trim(); assert.match(code, /^\d{6}$/); await box.close();
  await page.locator('#code input').first().click(); await page.keyboard.type(code);
  await page.waitForURL(/\/dashboard/, { timeout: 10000 });
  assert.match(await page.textContent('h1'), /Hi, Zawadi/);
  assert.ok((await page.textContent('#side-name')).includes('Zawadi'));
  await page.close();
});

test('a wrong code is refused and nothing is verified', async () => {
  const c = await browser.newContext(); const page = await c.newPage();
  const email = `wrong.${stamp}@example.com`;
  await page.goto(`${BASE}/signup`); await page.fill('#name', 'Wrong Code'); await page.fill('#email', email); await page.fill('#pw', 'Some-Password-1'); await page.check('#terms'); await page.click('button[type=submit]');
  await page.waitForURL(/\/verify-email/);
  await page.locator('#code input').first().click(); await page.keyboard.type('000000');
  await page.waitForSelector('.form-error');
  assert.match(page.url(), /verify-email/);
  assert.equal((await c.request.get(`${BASE}/api/me`)).status(), 401, 'still signed out');
  await c.close();
});

test('free item: claim it, then download the real ZIP', async () => {
  const page = await member.newPage();
  await page.goto(`${BASE}/asset/${ctx.freeSlug}`);
  await page.click('[data-act=claim]');
  await page.waitForSelector('[data-act=download]', { timeout: 10000 });
  const name = await download(page, '[data-act=download]'); assert.match(name, /\.zip$/);
  await page.goto(`${BASE}/dashboard/library`);
  await page.waitForSelector('.lcard'); assert.ok((await page.locator('.lcard').count()) >= 1);
  await page.close();
});

test('downloads are private: anonymous gets 401, a member without the item gets 403', async () => {
  const anon = await browser.newContext();
  const r1 = await anon.request.get(`${BASE}/api/assets/${ctx.paidSlug}/download-url`); assert.equal(r1.status(), 401);
  const r2 = await member.request.get(`${BASE}/api/assets/${ctx.paidSlug}/download-url`); assert.equal(r2.status(), 403);
  await anon.close();
});

test('paid items are switched off: no buy button, no checkout, no order taken', async () => {
  const page = await member.newPage();
  // a paid item is not reachable from the public catalogue any more
  const resp = await page.goto(`${BASE}/asset/${ctx.paidSlug}`);
  assert.equal(resp.status(), 404, 'a paid item returns 404 while paid items are off');
  // the checkout page itself does not exist
  const co = await page.goto(`${BASE}/checkout/${ctx.paidSlug}`);
  assert.equal(co.status(), 404, 'the checkout page returns 404');
  const purch = await page.goto(`${BASE}/dashboard/purchases`);
  assert.equal(purch.status(), 404, 'the purchases page returns 404');
  // a free item still works end to end
  await page.goto(`${BASE}/asset/${ctx.freeSlug}`);
  // The seeded member may already own this free item, so it is either "claim" or
  // "download" — what matters is that nothing offers to sell it.
  await page.waitForSelector('[data-act=claim], [data-act=download]');
  assert.equal(await page.locator('[data-act=buy]').count(), 0, 'no buy button on a free item');
  assert.equal(await page.locator('.price-big').count(), 0, 'no price is shown');
  await page.close();
});

test('admin: create an asset, it appears on the public site, a member cannot open admin', async () => {
  // the new member is refused
  const mp = await member.newPage(); const resp = await mp.goto(`${BASE}/admin`); assert.equal(resp.status(), 403); await mp.close();

  const ac = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ac.newPage();
  await page.goto(`${BASE}/login`); await page.fill('#email', ctx.admin.email); await page.fill('#pw', ctx.admin.password); await page.click('button[type=submit]');
  await page.waitForURL(/\/dashboard/);
  await page.goto(`${BASE}/admin/assets/new`);
  const title = `E2E Kit ${stamp}`;
  // One pack: the demo, the code, a license and a cover all live inside it.
  const zipPath = path.join(tmp, 'kit.zip');
  fs.writeFileSync(zipPath, createZip([
    { name: 'index.html', data: Buffer.from('<!doctype html><html><body style="background:#123;color:#fff;font:700 40px sans-serif;display:grid;place-items:center;height:100vh">E2E preview</body></html>') },
    { name: 'src/app.js', data: Buffer.from('console.log("hello from the kit")') },
    { name: 'LICENSE', data: Buffer.from('MIT License\n\nCopyright (c) 2026 Professor UI') },
    { name: 'pack.json', data: Buffer.from(JSON.stringify({ title, summary: 'Made by the browser test.', description: 'A kit created through the admin form.', demo: 'index.html' })) },
  ]));
  await page.setInputFiles('#pack', zipPath);
  await page.selectOption('#category', 'ui-components');
  // Paid items are switched off: there is no price field and nothing to sell.
  assert.equal(await page.locator('#price').count(), 0, 'the upload form has no price field');
  await page.click('button[type=submit]');
  // Upload succeeds; the item stays a DRAFT until the cover is in place and Publish is pressed.
  await page.waitForURL(/\/admin\/assets\/[^/]+\/edit/, { timeout: 30000 });
  await page.waitForSelector('#st');                       // the live status checklist
  const slug = (await page.inputValue('#slug')); assert.ok(slug.includes('e2e-kit'));
  assert.ok((await page.textContent('#st')).includes('Pack read'), 'the checklist reports the pack');
  // Publish is only unlocked with a cover. Give it a picture cover, then publish.
  const coverPath = path.join(tmp, 'cover.png');
  fs.writeFileSync(coverPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==', 'base64'));
  await page.setInputFiles('#cover', coverPath);
  const publishBtn = page.locator('button:has-text("Publish")').first();
  if (await publishBtn.count()) { await publishBtn.click(); await page.waitForTimeout(2500); }
  // public site, signed out
  const anon = await browser.newContext(); const pub = await anon.newPage();
  await pub.goto(`${BASE}/explore?q=${encodeURIComponent(title)}`);
  await pub.waitForSelector('.acard'); assert.ok((await pub.textContent('main')).includes(title));
  await pub.goto(`${BASE}/asset/${slug}`); await pub.waitForSelector('.stage iframe');
  assert.equal(await pub.locator('.price-big').count(), 0, 'no price is shown on the item page');
  assert.equal(await pub.locator('[data-act=buy]').count(), 0, 'there is no buy button');
  await pub.waitForSelector('.stage iframe');
  await anon.close(); await ac.close();
});

test('password reset: code from the mailbox, new password works, old one does not', async () => {
  const c = await browser.newContext(); const page = await c.newPage();
  await page.goto(`${BASE}/forgot-password`); await page.fill('#email', me.email); await page.click('#f1 button[type=submit]');
  await page.waitForSelector('#f2:not([hidden])');
  const { code } = await codeFor(c.request, me.email, '');
  await page.locator('#code input').first().click(); await page.keyboard.type(code);
  await page.waitForURL(/\/reset-password\?token=/, { timeout: 10000 });
  await page.fill('#pw', newPassword); await page.fill('#pw2', newPassword); await page.click('button[type=submit]');
  await page.waitForURL(/\/login\?reset=1/); assert.ok(await page.locator('.form-ok').isVisible());
  // old password is refused
  await page.fill('#email', me.email); await page.fill('#pw', me.password); await page.click('button[type=submit]'); await page.waitForSelector('.form-error');
  await page.fill('#pw', newPassword); await page.click('button[type=submit]'); await page.waitForURL(/\/dashboard/);
  await c.close();
});

test('mobile (390px): no sideways scroll on key pages, menu works, dashboard uses tabs', async () => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const page = await c.newPage();
  const paths = ['/', '/explore', `/asset/${ctx.paidSlug}`, '/c/dashboards', '/signup', '/login', '/help', '/license', '/terms'];
  for (const p of paths) {
    await page.goto(BASE + p); await page.waitForLoadState('networkidle');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 1, `${p} scrolls sideways by ${over}px`);
  }
  await page.goto(BASE + '/'); await page.click('#menu-btn'); assert.ok(await page.locator('#mobile-nav').isVisible()); await page.click('#mobile-nav a[href="/explore"]'); await page.waitForURL(/\/explore/);
  const h1 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('h1')).fontSize)); assert.ok(h1 <= 40, `h1 is ${h1}px on mobile`);
  // log in and check the dashboard
  await page.goto(`${BASE}/login`); await page.fill('#email', me.email); await page.fill('#pw', newPassword); await page.click('button[type=submit]'); await page.waitForURL(/\/dashboard/);
  assert.ok(await page.locator('.dash-tabs').isVisible()); assert.ok(!(await page.locator('.side').isVisible()));
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 1, `dashboard scrolls sideways by ${over}px`);
  await c.close();
});
