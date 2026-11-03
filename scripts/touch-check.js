// Touch check on a phone-sized emulated device: label centring in the mobile menu, press feedback on real touch events,
// and that no tap highlight / square outline remains. Screenshots of the pressed state go to /tmp/touch-*.png.
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..'); const PORT = 4700 + Math.floor(Math.random() * 200);
const start = () => new Promise((res, rej) => { const p = spawn(process.execPath, ['scripts/serve-dev.js', String(PORT)], { cwd: ROOT }); let b = ''; let c = null; p.stdout.on('data', (d) => { b += d; const m = /CONTEXT (.*)\n/.exec(b); if (m && !c) { c = JSON.parse(m[1]); res({ p, ctx: c }); } }); p.on('exit', () => { if (!c) rej(new Error('server exited')); }); });
(async () => {
  const { p, ctx } = await start(); const base = `http://127.0.0.1:${ctx.port}`; const browser = await chromium.launch(); const out = []; const ok = (n, v, extra = '') => { out.push(`${v ? 'PASS' : 'FAIL'}  ${n} ${extra}`); };
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); const page = await context.newPage(); const cdp = await context.newCDPSession(page);
    const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchCancel' ? [] : [{ x, y }] });
    const centre = async (sel) => page.evaluate((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2 + Math.min(30, r.width / 4), y: r.top + r.height / 2, w: r.width, h: r.height }; }, sel);
    const textCentre = (sel) => page.evaluate((s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(e); const t = rg.getBoundingClientRect(); return { dx: Math.abs((t.left + t.width / 2) - (r.left + r.width / 2)), dy: Math.abs((t.top + t.height / 2) - (r.top + r.height / 2)) }; }, sel);
    const pressed = (sel) => page.evaluate((s) => { const e = document.querySelector(s); const c = getComputedStyle(e); return { on: e.hasAttribute('data-pressed'), transform: c.transform, ra: c.getPropertyValue('--ra'), tap: c.webkitTapHighlightColor }; }, sel);
    const shot = async (sel, name, pad = 24) => { const r = await page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }, sel); await page.screenshot({ path: `/tmp/touch-${name}.png`, clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: Math.min(390, r.w + pad * 2), height: r.h + pad * 2 } }); };
    async function holdAndCheck(sel, name, expectScale) {
      if (!(await page.$(sel))) { ok(`${name}: element found (${sel})`, false); return; }
      const c = await centre(sel); await touch('touchStart', c.x, c.y); await page.waitForTimeout(110); let s = await pressed(sel);
      for (let i = 0; i < 8 && (parseFloat(s.ra) <= 0 || s.transform === 'none') && s.on; i++) { await page.waitForTimeout(50); s = await pressed(sel); } /* software rendering of the glass layers can delay the first frame */ await shot(sel, name); await touch('touchCancel');
      ok(`${name}: press sets [data-pressed]`, s.on); ok(`${name}: tap highlight is transparent`, /rgba\(0, 0, 0, 0\)|transparent/.test(s.tap), s.tap);
      if (expectScale) ok(`${name}: scaled while pressed`, s.transform !== 'none', s.transform);
      ok(`${name}: touch glow active`, parseFloat(s.ra) > 0, `--ra=${s.ra}`);
      await page.waitForTimeout(700); const after = await pressed(sel); ok(`${name}: released`, !after.on && (after.transform === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(after.transform)), after.transform);
    }
    // 1. anonymous mobile menu
    await page.goto(base + '/', { waitUntil: 'networkidle' }); await page.tap('#menu-btn'); await page.waitForSelector('#mobile-nav:not([hidden])');
    for (const [sel, n] of [['#mobile-nav a[href="/signup"]', 'create-account'], ['#mobile-nav a[href="/login"]', 'log-in']]) { const t = await textCentre(sel); ok(`${n}: label centred`, t.dx < 1.5 && t.dy < 1.5, `dx=${t.dx.toFixed(1)} dy=${t.dy.toFixed(1)}`); }
    await holdAndCheck('#mobile-nav a[href="/signup"]', 'create-account', true);
    await holdAndCheck('#mobile-nav a[href="/login"]', 'log-in', true);
    await shot('#mobile-nav a[href="/login"]', 'menu-bottom', 80);
    await page.tap('#menu-btn');
    // 2. other controls
    await page.goto(base + '/explore', { waitUntil: 'networkidle' }); await page.waitForSelector('.acard'); await page.waitForTimeout(600);
    await holdAndCheck('.chip', 'chip', true); await holdAndCheck('.acard', 'card', true);
    await holdAndCheck('[aria-label="Price"] button[data-price="free"]', 'segment', true);
    // 3. logged-in menu: Log out label centred
    await page.goto(base + '/api/config'); await page.evaluate(async (w) => { const csrf = decodeURIComponent((document.cookie.split('; ').find((c) => c.startsWith('pui_csrf=')) || '').split('=')[1] || ''); await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(w) }); }, ctx.member);
    await page.goto(base + '/', { waitUntil: 'networkidle' }); await page.tap('#menu-btn'); await page.waitForSelector('#logout-m');
    const lo = await textCentre('#logout-m'); ok('log-out: label centred', lo.dx < 1.5 && lo.dy < 1.5, `dx=${lo.dx.toFixed(1)} dy=${lo.dy.toFixed(1)}`);
    await holdAndCheck('#logout-m', 'log-out', true); await shot('#logout-m', 'menu-member', 120);
    // 4. keyboard focus ring still follows the shape (not a square)
    const radius = await page.evaluate(() => { const b = document.querySelector('.site-header .btn, .site-header .icon-btn'); b.focus({ focusVisible: true }); return getComputedStyle(b).borderRadius; }); ok('focus keeps the control\'s own radius', parseFloat(radius) > 20, radius);
  } finally { await browser.close(); p.kill(); }
  console.log(out.join('\n')); process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
