#!/usr/bin/env python3
"""
Visual rules checker for Professor UI.

Starts the app on a throwaway seeded database, opens every page in scripts/pages.json at the
given widths (default 390 and 1440) with Playwright, and checks:

  (a) Background neutrality: 8 sample points on the real screenshot (corners, middle, three scroll
      depths), each chosen where no content or card is painted. Every point must be neutral
      (|R-G|, |G-B|, |R-B| <= 3) and dark (max channel <= 12).
  (b) Glow only where allowed: [data-glow] elements may only live inside the hero or the final
      call-to-action zone, their gradient may not exceed 18% opacity, they must fade to the plain
      background at their own edge, and no other element may paint a large radial gradient.
  (c) Contrast from computed styles against the pixels that really sit behind each piece of text
      (a second screenshot with the text made transparent). Body text (p, li, dd, td at 16px or
      larger) needs 7:1. Every other piece of text needs 4.5:1.
  (d) Accent and category fills: any non-neutral background colour must be fully opaque with HSL
      saturation of at least 60%.

Usage:
  python3 scripts/check-visual.py [--pages home,explore] [--widths 390,1440] [--out reports]

Exit code 0 when everything passes, 1 otherwise. Writes reports/check-visual.json and
reports/check-visual.md (the table that goes in the final report).
"""
import argparse
import json
import os
import random
import re
import statistics
import subprocess
import sys
import time
from io import BytesIO
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
HEIGHTS = {390: 844, 768: 1024, 1440: 900}

# ---------------------------------------------------------------------------------------------
# Browser-side collectors
# ---------------------------------------------------------------------------------------------
JS_COLLECT = r"""
() => {
  const out = { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight, glows: [], cands: [], texts: [], fills: [], bigRadials: [] };
  const num = (s) => (s || '').match(/-?\d*\.?\d+/g)?.map(Number) || [];
  const parseColor = (s) => { const n = num(s); if (!s || n.length < 3) return null; return { r: n[0], g: n[1], b: n[2], a: n.length > 3 ? n[3] : 1 }; };
  const cs = (e) => getComputedStyle(e);
  const sel = (e) => { let s = e.tagName.toLowerCase(); if (e.id) s += '#' + e.id; const c = (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.'); if (c) s += '.' + c; return s; };
  const absRect = (r) => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height });
  const effOpacity = (e) => { let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= parseFloat(cs(n).opacity); return o; };
  const hiddenChain = (e) => { for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = cs(n); if (s.display === 'none' || s.visibility === 'hidden') return true; } return false; };
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'HEAD', 'OPTION', 'TEMPLATE']);

  document.querySelectorAll('[data-glow]').forEach((g) => {
    const r = absRect(g.getBoundingClientRect()); const s = cs(g);
    const m = [...(s.backgroundImage.matchAll(/rgba\(([^)]*)\)/g))].map((x) => num(x[1])[3] ?? 1);
    let zone = ''; for (let n = g.parentElement; n && n !== document.body; n = n.parentElement) { const k = `${n.id} ${n.className}`; if (/hero|cta|final/i.test(k)) { zone = sel(n); break; } }
    out.glows.push({ sel: sel(g), rect: r, maxAlpha: m.length ? Math.max(...m) : null, opacity: parseFloat(s.opacity), zone, radial: /radial-gradient/.test(s.backgroundImage) });
  });

  // Large radial gradients outside a glow element are decoration we do not allow.
  document.querySelectorAll('body *').forEach((e) => {
    if (SKIP.has(e.tagName) || e.closest('[data-glow]')) return;
    const s = cs(e); if (!/radial-gradient/.test(s.backgroundImage) || s.display === 'none') return;
    const r = e.getBoundingClientRect(); if (r.width > 300 && r.height > 120) out.bigRadials.push(sel(e));
  });

  // Candidate background sample points: only where every element under the point paints nothing but the page background.
  const bodyEls = new Set([document.documentElement, document.body]);
  const clear = (x, y, ignoreGlow = false) => {
    const stack = document.elementsFromPoint(x, y);
    for (const e of stack) {
      if (bodyEls.has(e)) continue;
      if (e.closest('[data-glow]')) { if (ignoreGlow) continue; return 'glow'; }
      if (['IMG', 'SVG', 'CANVAS', 'VIDEO', 'IFRAME', 'INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A', 'PICTURE', 'DIALOG', 'DETAILS'].includes(e.tagName.toUpperCase()) || e instanceof SVGElement) return false;
      for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return false;
      const s = cs(e); const c = parseColor(s.backgroundColor);
      if (s.backgroundImage !== 'none') return false;
      if (c && c.a > 0 && !(Math.max(c.r, c.g, c.b) <= 12 && Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) <= 3)) return false;
    }
    return true;
  };
  out.clearAt = null;
  const H = Math.min(out.h, out.vh);
  const xs = []; for (let x = 8; x < out.vw; x += 40) xs.push(x); xs.push(out.vw - 8);
  for (let y = 8; y < H; y += 24) for (const x of xs) { const c = clear(x, y); if (c === true) out.cands.push([x, y]); }

  // Edge points of each glow, for the "fades to nothing" check.
  out.glows.forEach((g) => {
    const r = g.rect; g.edges = [];
    [[r.x + r.w / 2, r.y + 3], [r.x + r.w / 2, r.y + r.h - 3], [r.x + 3, r.y + r.h / 2], [r.x + r.w - 3, r.y + r.h / 2]].forEach(([x, y]) => {
      if (x < 0 || y < 0 || x >= out.vw || y >= H) return;
      const ok = clear(x, y, true) === true;
      if (ok) g.edges.push([Math.round(x), Math.round(y)]);
    });
  });

  // Text records
  const all = document.body.querySelectorAll('*');
  all.forEach((e) => {
    if (SKIP.has(e.tagName) || e.closest('iframe, option, select, template')) return;
    const nodes = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!nodes.length) return;
    if (hiddenChain(e) || e.closest('.sr') || e.matches('.sr')) return;
    const s = cs(e); const op = effOpacity(e); if (op < 0.05) return;
    if (e.closest('[disabled], [aria-disabled="true"]') && !e.closest('.reveal')) return;
    const rects = [];
    nodes.forEach((n) => { const rg = document.createRange(); rg.selectNodeContents(n); [...rg.getClientRects()].forEach((q) => { if (q.width > 1 && q.height > 1) rects.push(absRect(q)); }); });
    if (!rects.length) return;
    const x0 = Math.min(...rects.map((r) => r.x)), y0 = Math.min(...rects.map((r) => r.y)), x1 = Math.max(...rects.map((r) => r.x + r.w)), y1 = Math.max(...rects.map((r) => r.y + r.h));
    if (x1 < 0 || x0 > out.vw || y0 > out.h || y1 < 0) return;
    // clipped away by an overflow container?
    let clipped = false; for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const ns = cs(n); if (/(hidden|clip|auto|scroll)/.test(ns.overflow + ns.overflowX + ns.overflowY)) { const r = n.getBoundingClientRect(); if (r.width === 0 || r.height === 0) { clipped = true; break; } const cx = (x0 + x1) / 2 - scrollX, cy = (y0 + y1) / 2 - scrollY; if (cx < r.left - 1 || cx > r.right + 1 || cy < r.top - 1 || cy > r.bottom + 1) { clipped = true; break; } } }
    if (clipped) return;
    const isSvg = e instanceof SVGElement;
    const col = parseColor(isSvg ? s.fill : s.color); if (!col) return;
    const body = !!e.closest('p, li, dd, td') && parseFloat(s.fontSize) >= 16;
    out.texts.push({ sel: sel(e), text: nodes.map((n) => n.textContent.trim()).join(' ').slice(0, 48), rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, color: col, alpha: col.a * op, size: parseFloat(s.fontSize), weight: parseInt(s.fontWeight, 10) || 400, body, glow: !!e.closest('[data-glow]') });
  });

  // Fills
  document.body.querySelectorAll('*').forEach((e) => {
    if (SKIP.has(e.tagName) || e.closest('[data-glow]') || hiddenChain(e)) return;
    const s = cs(e); const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
    const colors = [];
    const c = parseColor(s.backgroundColor); if (c && c.a > 0) colors.push({ ...c, from: 'background-color' });
    if (/gradient/.test(s.backgroundImage) && !/radial/.test(s.backgroundImage)) [...s.backgroundImage.matchAll(/rgba?\(([^)]*)\)/g)].forEach((m) => { const n = num(m[1]); colors.push({ r: n[0], g: n[1], b: n[2], a: n[3] ?? 1, from: 'gradient' }); });
    colors.forEach((k) => { const mx = Math.max(k.r, k.g, k.b), mn = Math.min(k.r, k.g, k.b); if (mx - mn < 12) return; out.fills.push({ sel: sel(e), c: [k.r, k.g, k.b], a: k.a, from: k.from, op: effOpacity(e) }); });
  });
  return out;
}
"""

JS_SETTLE = r"""
async () => {
  const h = document.documentElement.scrollHeight;
  for (let y = 0; y < h; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 70)); }
  scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 400));
  scrollTo(0, 0); await new Promise((r) => setTimeout(r, 700));
}
"""

TEXTLESS_CSS = "*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;fill:transparent!important}"


# ---------------------------------------------------------------------------------------------
# Maths
# ---------------------------------------------------------------------------------------------
def lin(c):
    c /= 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def luminance(rgb):
    r, g, b = rgb
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def ratio(fg, bg):
    a, b = luminance(fg), luminance(bg)
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


def hsl_sat(r, g, b):
    r, g, b = r / 255.0, g / 255.0, b / 255.0
    mx, mn = max(r, g, b), min(r, g, b)
    l = (mx + mn) / 2
    if mx == mn:
        return 0.0
    d = mx - mn
    return d / (1 - abs(2 * l - 1)) if 0 < l < 1 else 0.0


def block_mean(img, x, y, r=2):
    w, h = img.size
    px = img.load()
    vals = []
    for yy in range(max(0, y - r), min(h, y + r + 1)):
        for xx in range(max(0, x - r), min(w, x + r + 1)):
            vals.append(px[xx, yy][:3])
    if not vals:
        return (0, 0, 0)
    return tuple(sum(v[i] for v in vals) / len(vals) for i in range(3))


def region_median(img, rect, rng):
    w, h = img.size
    x0, y0 = max(0, int(rect['x'])), max(0, int(rect['y']))
    x1, y1 = min(w, int(rect['x'] + rect['w'])), min(h, int(rect['y'] + rect['h']))
    if x1 <= x0 or y1 <= y0:
        return None
    px = img.load()
    pts = []
    n = 120
    for _ in range(n):
        pts.append(px[rng.randint(x0, x1 - 1), rng.randint(y0, y1 - 1)][:3])
    return tuple(statistics.median(p[i] for p in pts) for i in range(3))


# ---------------------------------------------------------------------------------------------
# Server and login
# ---------------------------------------------------------------------------------------------
def start_server(port):
    p = subprocess.Popen(['node', 'scripts/serve-dev.js', str(port)], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    ctx = None
    t0 = time.time()
    while time.time() - t0 < 90:
        line = p.stdout.readline()
        if not line:
            if p.poll() is not None:
                break
            continue
        if line.startswith('CONTEXT '):
            ctx = json.loads(line[8:])
            break
    if not ctx:
        p.kill()
        raise SystemExit('Could not start the dev server')
    return p, ctx


def login(page, base, who):
    page.goto(f'{base}/api/config')
    status = page.evaluate(
        """async (who) => { const csrf = decodeURIComponent((document.cookie.split('; ').find((c) => c.startsWith('pui_csrf=')) || '').split('=')[1] || '');
        const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(who) }); return r.status; }""",
        who)
    if status != 200:
        raise SystemExit(f'login failed ({status})')


# ---------------------------------------------------------------------------------------------
# Checks for one page at one width
# ---------------------------------------------------------------------------------------------
def pick_points(cands, w, h):
    """Corners, middle and three scroll depths, each snapped to the nearest clear candidate."""
    if not cands:
        return []
    H = max(h, 1)
    targets = [(24, 90), (w - 24, 90), (24, H * 0.92), (w - 24, H * 0.92), (w / 2, H / 2), (24, H * 0.25), (w - 24, H * 0.5), (24, H * 0.75)]
    chosen = []
    for tx, ty in targets:
        best = min((c for c in cands if tuple(c) not in chosen), key=lambda c: (c[0] - tx) ** 2 + (c[1] - ty) ** 2, default=None)
        if best:
            chosen.append(tuple(best))
    return chosen


def check_page(page, browser_page_name, url, width, rng):
    if page.goto(url, wait_until='domcontentloaded') is None:  # same-page hash change: load it fresh
        page.reload(wait_until='domcontentloaded')
    page.wait_for_load_state('networkidle')
    page.evaluate(JS_SETTLE)
    full = page.evaluate('document.documentElement.scrollHeight')
    page.set_viewport_size({'width': width, 'height': min(full, 12000)})
    page.wait_for_timeout(900)
    page.evaluate('scrollTo(0,0)')
    data = page.evaluate(JS_COLLECT)
    shot_a = Image.open(BytesIO(page.screenshot())).convert('RGB')
    style = page.add_style_tag(content=TEXTLESS_CSS)
    page.wait_for_timeout(150)
    shot_b = Image.open(BytesIO(page.screenshot())).convert('RGB')
    style.evaluate('e => e.remove()')
    page.set_viewport_size({'width': width, 'height': HEIGHTS.get(width, 900)})

    res = {'page': browser_page_name, 'width': width, 'fail': []}

    # (a) background neutrality
    pts = pick_points(data['cands'], data['vw'], min(data['h'], data['vh']))
    worst_dev, worst_max, samples = 0.0, 0.0, []
    for (x, y) in pts:
        r, g, b = block_mean(shot_a, x, y, 2)
        dev = max(abs(r - g), abs(g - b), abs(r - b))
        mx = max(r, g, b)
        samples.append({'x': x, 'y': y, 'rgb': [round(r, 1), round(g, 1), round(b, 1)]})
        worst_dev, worst_max = max(worst_dev, dev), max(worst_max, mx)
        if dev > 3 or mx > 12:
            res['fail'].append(f'(a) background at ({x},{y}) is rgb({r:.0f},{g:.0f},{b:.0f})')
    res['a'] = {'points': len(pts), 'worst_dev': round(worst_dev, 1), 'worst_max': round(worst_max, 1), 'samples': samples}
    if len(pts) < 8:
        res['a']['note'] = f'only {len(pts)} clear points'

    # (b) glow confinement
    glows = data['glows']
    bad = []
    for gl in glows:
        if not gl['zone']:
            bad.append(f"{gl['sel']} is not inside the hero or final call to action")
        if gl['maxAlpha'] is not None and gl['maxAlpha'] * gl['opacity'] > 0.1801:
            bad.append(f"{gl['sel']} gradient alpha {gl['maxAlpha'] * gl['opacity']:.2f} is above 0.18")
        if not gl['radial']:
            bad.append(f"{gl['sel']} is not a radial gradient")
        for (x, y) in gl['edges']:
            r, g, b = block_mean(shot_a, x, y, 1)
            if max(r, g, b) > 12 + 0.5 or max(abs(r - g), abs(g - b), abs(r - b)) > 3.5:
                bad.append(f"{gl['sel']} edge at ({x},{y}) is rgb({r:.0f},{g:.0f},{b:.0f}), not plain background")
    for s in data['bigRadials']:
        bad.append(f'{s} paints a large radial gradient outside a glow zone')
    res['b'] = {'glows': len(glows), 'problems': bad}
    res['fail'] += [f'(b) {m}' for m in bad]

    # (c) contrast
    worst_body, worst_any, checked, cfail = 99.0, 99.0, 0, []
    for t in data['texts']:
        bg = region_median(shot_b, t['rect'], rng)
        if bg is None:
            continue
        a = max(0.0, min(1.0, t['alpha']))
        fg = (t['color']['r'], t['color']['g'], t['color']['b'])
        fgc = tuple(a * fg[i] + (1 - a) * bg[i] for i in range(3))
        cr = ratio(fgc, bg)
        need = 7.0 if t['body'] else 4.5
        checked += 1
        if t['body']:
            worst_body = min(worst_body, cr)
        worst_any = min(worst_any, cr)
        if cr + 0.005 < need:
            cfail.append({'sel': t['sel'], 'text': t['text'], 'ratio': round(cr, 2), 'need': need, 'size': t['size'], 'fg': [round(v) for v in fgc], 'bg': [round(v) for v in bg]})
    # one line per distinct selector and text keeps the report readable
    seen, uniq = set(), []
    for f in cfail:
        k = (f['sel'], f['text'])
        if k not in seen:
            seen.add(k)
            uniq.append(f)
    res['c'] = {'checked': checked, 'worst_body': None if worst_body == 99.0 else round(worst_body, 2), 'worst_any': None if worst_any == 99.0 else round(worst_any, 2), 'failures': uniq}
    res['fail'] += [f"(c) {f['sel']} \"{f['text']}\" {f['ratio']}:1 needs {f['need']}:1 (text rgb{tuple(f['fg'])} on rgb{tuple(f['bg'])})" for f in uniq]

    # (d) accent saturation
    dfail, minsat, n = [], 1.0, 0
    for f in data['fills']:
        r, g, b = f['c']
        sat = hsl_sat(r, g, b)
        n += 1
        minsat = min(minsat, sat)
        if sat < 0.6 or f['a'] < 0.999 or f['op'] < 0.999:
            dfail.append(f"{f['sel']} {f['from']} rgb({r:.0f},{g:.0f},{b:.0f}) alpha {f['a'] * f['op']:.2f} saturation {sat * 100:.0f}%")
    uniqd = sorted(set(dfail))
    res['d'] = {'fills': n, 'min_sat': round(minsat * 100) if n else None, 'failures': uniqd}
    res['fail'] += [f'(d) {m}' for m in uniqd]
    res['overflow'] = data['w'] - data['vw']
    return res


# ---------------------------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pages', default='')
    ap.add_argument('--widths', default='390,1440')
    ap.add_argument('--out', default='reports')
    ap.add_argument('--port', type=int, default=0)
    args = ap.parse_args()
    only = [p for p in args.pages.split(',') if p]
    widths = [int(w) for w in args.widths.split(',')]
    port = args.port or 4500 + random.randint(0, 400)
    pages = [p for p in json.loads((ROOT / 'scripts/pages.json').read_text()) if not only or p['name'] in only]
    rng = random.Random(7)
    server, ctx = start_server(port)
    base = f"http://127.0.0.1:{ctx['port']}"
    results = []
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            for width in widths:
                for role in ('none', 'member', 'admin'):
                    todo = [p for p in pages if p.get('role', 'none') == role]
                    if not todo:
                        continue
                    context = browser.new_context(viewport={'width': width, 'height': HEIGHTS.get(width, 900)}, device_scale_factor=1, has_touch=width < 700)
                    page = context.new_page()
                    if role != 'none':
                        login(page, base, ctx[role])
                    for pg in todo:
                        url = base + re.sub(r'\{(\w+)\}', lambda m: str(ctx[m.group(1)]), pg['path'])
                        try:
                            r = check_page(page, pg['name'], url, width, rng)
                        except Exception as e:  # a crash is a failure, not something to hide
                            r = {'page': pg['name'], 'width': width, 'fail': [f'checker error: {e}'], 'a': {}, 'b': {}, 'c': {}, 'd': {}}
                        results.append(r)
                        print(f"{'PASS' if not r['fail'] else 'FAIL'}  {pg['name']:<26} {width}", flush=True)
                    context.close()
            browser.close()
    finally:
        server.terminate()

    out = ROOT / args.out
    out.mkdir(parents=True, exist_ok=True)
    (out / 'check-visual.json').write_text(json.dumps(results, indent=1))

    def cell(v, fmt='{}'):
        return '-' if v in (None, '') else fmt.format(v)

    lines = ['| Page | Width | (a) background: points, worst spread, worst max | (b) glow: zones, issues | (c) contrast: texts, worst body, worst any, fails | (d) fills: count, min saturation, fails | Result |', '|---|---|---|---|---|---|---|']
    for r in sorted(results, key=lambda r: (r['page'], r['width'])):
        a, b, c, d = r.get('a', {}), r.get('b', {}), r.get('c', {}), r.get('d', {})
        lines.append(
            f"| {r['page']} | {r['width']} | {a.get('points', '-')} pts, {cell(a.get('worst_dev'))}, {cell(a.get('worst_max'))} | {b.get('glows', '-')} zones, {len(b.get('problems', []))} | "
            f"{c.get('checked', '-')}, {cell(c.get('worst_body'), '{}:1')}, {cell(c.get('worst_any'), '{}:1')}, {len(c.get('failures', []))} | "
            f"{d.get('fills', '-')}, {cell(d.get('min_sat'), '{}%')}, {len(d.get('failures', []))} | {'PASS' if not r['fail'] else 'FAIL'} |")
    total_fail = sum(1 for r in results if r['fail'])
    lines.append('')
    lines.append(f"{len(results) - total_fail} of {len(results)} page and width combinations pass.")
    (out / 'check-visual.md').write_text('\n'.join(lines) + '\n')
    print('\n' + '\n'.join(lines))
    if total_fail:
        print('\nFAILURES')
        for r in results:
            for m in r['fail']:
                print(f"- {r['page']}@{r['width']}: {m}")
    sys.exit(1 if total_fail else 0)


if __name__ == '__main__':
    main()
