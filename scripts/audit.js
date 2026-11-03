// Design and quality audit of every page: wording, type scale, tracking, hairlines, dead links, labels, console errors, overflow.
//   node scripts/audit.js [--pages a,b] [--widths 390,1440]     exit code 1 when anything is flagged
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const only = (arg('pages', '') || '').split(',').filter(Boolean);
const widths = arg('widths', '390,1440').split(',').map(Number);
const PORT = 4300 + Math.floor(Math.random() * 300);
const FORBIDDEN = /\b(students?|courses?|schools?|aict|lecturers?|universit(?:y|ies)|semesters?|assignments?|coursework)\b/i;

function start() {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['scripts/serve-dev.js', String(PORT)], { cwd: ROOT, env: process.env }); let buf = ''; let ctx = null;
    p.stdout.on('data', (d) => { buf += d; const m = /CONTEXT (.*)\n/.exec(buf); if (m && !ctx) { ctx = JSON.parse(m[1]); resolve({ p, ctx }); } });
    p.on('exit', (c) => { if (!ctx) reject(new Error('server exited ' + c)); });
  });
}
async function login(page, base, who) {
  await page.goto(`${base}/api/config`);
  const s = await page.evaluate(async (w) => { const csrf = decodeURIComponent((document.cookie.split('; ').find((c) => c.startsWith('pui_csrf=')) || '').split('=')[1] || ''); return (await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(w) })).status; }, who);
  if (s !== 200) throw new Error('login failed');
}
const COLLECT = () => {
  const out = { minFont: 99, minFontEl: '', h1: [], upper: [], tracking: [], lh: [], hairlines: 0, btns: 0, btnArrows: 0, unlabeled: [], noAlt: [], deadLinks: [], hrefs: [], words: '', overflow: document.documentElement.scrollWidth - innerWidth };
  const sel = (e) => { let s = e.tagName.toLowerCase(); const c = (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.'); return c ? `${s}.${c}` : s; };
  const vis = (e) => { for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; } const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  document.body.querySelectorAll('*').forEach((e) => {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME'].includes(e.tagName) || e.closest('iframe, .sr') || !vis(e)) return;
    const s = getComputedStyle(e);
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) {
      let size = parseFloat(s.fontSize);
      if (e instanceof SVGElement) { const svg = e.ownerSVGElement; const m = svg && svg.getScreenCTM(); if (m) size *= m.a; }
      if (size < 14 - 0.05 && size < out.minFont) { out.minFont = +size.toFixed(1); out.minFontEl = `${sel(e)} "${e.textContent.trim().slice(0, 30)}"`; }
      if (s.textTransform === 'uppercase' && parseFloat(s.letterSpacing) > 0.02 * parseFloat(s.fontSize) && size < 16) out.upper.push(sel(e));
      const ls = parseFloat(s.letterSpacing); if (!isNaN(ls) && Math.abs(ls) > 0.025 * parseFloat(s.fontSize) && !/code|mono|bigcode|count/.test(String(e.className)) && !e.closest('.bigcode, .code-input, .err-code, .price-big, .stat, .co-total, .inv-total')) out.tracking.push(`${sel(e)} ${ls.toFixed(2)}px`);
      if (/^H[1-4]$/.test(e.tagName)) { const lh = parseFloat(s.lineHeight) / parseFloat(s.fontSize); if (!(e.tagName === 'H3' || e.tagName === 'H4') && (lh < 1.14 || lh > 1.26)) out.lh.push(`${e.tagName.toLowerCase()} ${lh.toFixed(2)} "${e.textContent.trim().slice(0, 24)}"`); }
    }
    if (e.tagName === 'H1') out.h1.push(+parseFloat(s.fontSize).toFixed(1));
    const bw = ['Top', 'Right', 'Bottom', 'Left'].filter((k) => parseFloat(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== 'none' && !/rgba\(\d+, \d+, \d+, 0\)/.test(s[`border${k}Color`])).length; if (bw) out.hairlines++;
    if (e.matches('.btn, button.icon-btn') && !e.closest('.tabs, .seg') && e.textContent.trim()) { out.btns++; if (e.querySelector('svg') && /arrow|chevron/i.test(e.innerHTML.slice(0, 400)) ) out.btnArrows++; }
    if (e.matches('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea') && !e.closest('.code-input')) { const name = e.getAttribute('aria-label') || (e.id && document.querySelector(`label[for="${e.id}"]`)) || e.closest('label'); if (!name) out.unlabeled.push(sel(e) + (e.id ? '#' + e.id : '')); }
    if (e.tagName === 'IMG' && !e.hasAttribute('alt')) out.noAlt.push(e.src.slice(-30));
    if (e.tagName === 'A') { const h = e.getAttribute('href'); if (e.getAttribute('aria-disabled') === 'true') {} else if (!h || h === '#' || /^javascript:/i.test(h)) out.deadLinks.push(`${sel(e)} "${e.textContent.trim().slice(0, 24)}"`); else if (h.startsWith('/')) out.hrefs.push(h.split('#')[0].split('?')[0]); }
  });
  out.words = document.body.innerText + ' ' + document.title + ' ' + (document.querySelector('meta[name=description]')?.content || '');
  return out;
};

(async () => {
  const { p, ctx } = await start(); const base = `http://127.0.0.1:${ctx.port}`;
  const pages = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/pages.json'), 'utf8')).filter((x) => !only.length || only.includes(x.name));
  const browser = await chromium.launch(); const issues = []; const hrefs = new Map(); const rows = [];
  try {
    for (const w of widths) for (const role of ['none', 'member', 'admin']) {
      const todo = pages.filter((x) => (x.role || 'none') === role); if (!todo.length) continue;
      const context = await browser.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 } }); const page = await context.newPage();
      const errs = []; page.on('pageerror', (e) => errs.push(`pageerror ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
      page.on('response', (r) => { const u = r.url(); if (u.startsWith(base) && r.status() >= 500) errs.push(`${r.status()} ${u.replace(base, '')}`); });
      if (role !== 'none') await login(page, base, ctx[role]);
      for (const pg of todo) {
        errs.length = 0; const url = pg.path.replace(/\{(\w+)\}/g, (_, k) => ctx[k]);
        const resp = await page.goto(base + url, { waitUntil: 'domcontentloaded' }); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(500);
        const r = await page.evaluate(COLLECT); const tag = `${pg.name}@${w}`; const add = (m) => issues.push(`${tag}: ${m}`);
        const bad = r.words.match(FORBIDDEN); if (bad) add(`forbidden word "${bad[0]}"`);
        if (r.minFont < 14) add(`text under 14px: ${r.minFont}px ${r.minFontEl}`);
        r.upper.slice(0, 3).forEach((u) => add(`small uppercase tracked label ${u}`));
        r.tracking.slice(0, 3).forEach((u) => add(`unusual letter spacing ${u}`));
        r.lh.slice(0, 3).forEach((u) => add(`heading line height ${u}`));
        r.h1.forEach((s) => { const lim = w < 700 ? [26, 40] : [28, 56]; if (s < lim[0] || s > lim[1]) add(`h1 is ${s}px`); });
        if (r.btns >= 3 && r.btnArrows / r.btns > 0.5) add('arrow on most buttons');
        r.unlabeled.slice(0, 4).forEach((u) => add(`input without a label ${u}`));
        r.noAlt.slice(0, 3).forEach((u) => add(`image without alt ${u}`));
        r.deadLinks.slice(0, 3).forEach((u) => add(`dead link ${u}`));
        if (r.overflow > 1) add(`horizontal overflow ${r.overflow}px`);
        if (r.hairlines > 14) add(`${r.hairlines} elements with hairline borders`);
        errs.slice(0, 3).forEach((e) => add(`runtime error: ${e}`));
        const expect = pg.name === '404' ? 404 : pg.name === '403' ? 403 : 200; if (resp && resp.status() !== expect) add(`status ${resp.status()} (expected ${expect})`);
        r.hrefs.forEach((h) => hrefs.set(h, hrefs.get(h) || `${tag}`));
        rows.push({ page: pg.name, w, h1: r.h1.join('/') || '-', minFont: r.minFont === 99 ? '>=14' : r.minFont, hairlines: r.hairlines, links: r.hrefs.length });
      }
      await context.close();
    }
    // every internal link must resolve
    const ctxA = await browser.newContext(); const pa = await ctxA.newPage(); await login(pa, base, ctx.admin);
    for (const [h, from] of hrefs) { if (/^\/(api|storage)\//.test(h)) continue; const r = await ctxA.request.get(base + h, { maxRedirects: 3 }); if (r.status() >= 400 && !(h === '/dev/mailbox')) issues.push(`link ${h} (first seen on ${from}) answers ${r.status()}`); }
    await ctxA.close();
  } finally { await browser.close(); p.kill(); }
  const uniq = [...new Set(issues)];
  console.log(`Audited ${rows.length} page/width combinations, ${hrefs.size} distinct internal links.`);
  console.log(uniq.length ? `\nISSUES (${uniq.length})\n- ${uniq.join('\n- ')}` : '\nNo issues.');
  fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'reports/audit.json'), JSON.stringify({ rows, issues: uniq }, null, 1));
  process.exit(uniq.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
