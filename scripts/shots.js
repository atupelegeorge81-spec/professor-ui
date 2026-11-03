// Screenshots every page at 390 / 768 / 1440 into screenshots/<page>-<width>.png (scrolls first so reveals and previews show).
//   node scripts/shots.js [--pages home,explore] [--widths 390,1440]
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const only = (arg('pages', '') || '').split(',').filter(Boolean);
const widths = (arg('widths', '390,768,1440')).split(',').map(Number);
const heights = { 390: 844, 768: 1024, 1440: 900 };
const PORT = 4100 + Math.floor(Math.random() * 400);

function startServer() {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['scripts/serve-dev.js', String(PORT)], { cwd: ROOT, env: process.env });
    let buf = ''; let ctx = null;
    p.stdout.on('data', (d) => { buf += d; const m = /CONTEXT (.*)\n/.exec(buf); if (m && !ctx) { ctx = JSON.parse(m[1]); resolve({ p, ctx }); } });
    p.stderr.on('data', (d) => process.stderr.write(d));
    p.on('exit', (c) => { if (!ctx) reject(new Error('server exited ' + c)); });
  });
}
async function login(page, base, who) {
  await page.goto(`${base}/api/config`);
  const r = await page.evaluate(async ({ who }) => {
    const csrf = decodeURIComponent((document.cookie.split('; ').find((c) => c.startsWith('pui_csrf=')) || '').split('=')[1] || '');
    const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(who) });
    return res.status;
  }, { who });
  if (r !== 200) throw new Error('login failed ' + r);
}
async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 500) { await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(90); }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(900);
}
(async () => {
  const { p, ctx } = await startServer();
  const base = `http://127.0.0.1:${ctx.port}`;
  const pages = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/pages.json'), 'utf8')).filter((x) => !only.length || only.includes(x.name));
  const browser = await chromium.launch();
  fs.mkdirSync(path.join(ROOT, 'screenshots'), { recursive: true });
  const problems = [];
  try {
    for (const w of widths) {
      for (const role of ['none', 'member', 'admin']) {
        const todo = pages.filter((x) => (x.role || 'none') === role); if (!todo.length) continue;
        const context = await browser.newContext({ viewport: { width: w, height: heights[w] || 900 }, deviceScaleFactor: 1, hasTouch: w < 700 });
        const page = await context.newPage();
        page.on('pageerror', (e) => problems.push(`${role}@${w} pageerror: ${e.message}`));
        page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`); });
        if (role !== 'none') await login(page, base, ctx[role]);
        for (const pg of todo) {
          const url = pg.path.replace(/\{(\w+)\}/g, (_, k) => ctx[k]);
          const resp = await page.goto(base + url, { waitUntil: 'domcontentloaded' });
          await settle(page);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (overflow > 1) problems.push(`${pg.name}@${w}: horizontal overflow ${overflow}px`);
          // Off-screen sandboxed iframes are not painted into a full-page capture, so make the viewport as tall as the page first.
          const full = await page.evaluate(() => document.documentElement.scrollHeight);
          await page.setViewportSize({ width: w, height: Math.min(full, 16000) }); await page.waitForTimeout(1200);
          await page.screenshot({ path: path.join(ROOT, 'screenshots', `${pg.name}-${w}.png`) });
          await page.setViewportSize({ width: w, height: heights[w] || 900 });
          console.log(`${pg.name}-${w}.png  (${resp ? resp.status() : "hash"})`);
        }
        await context.close();
      }
    }
  } finally { await browser.close(); p.kill(); }
  if (problems.length) { console.log('\nPROBLEMS'); [...new Set(problems)].forEach((x) => console.log(' -', x)); }
})().catch((e) => { console.error(e); process.exit(1); });
