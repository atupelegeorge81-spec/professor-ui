'use strict';
// Keep Prof's paired eyes straight and level in dynamic drawings, the three
// inline logo marks and the static browser favicon.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const loadMascot = async () => import(`data:text/javascript;base64,${Buffer.from(read('web/assets/js/lib/mascot.js')).toString('base64')}`);

test('all 24 faces use identical eye geometry on the same baseline', async () => {
  const m = await loadMascot();
  assert.equal(m.EMOTIONS.length, 24);
  for (const mood of m.EMOTIONS) {
    const svg = m.mascot({ mood });
    const anchors = [...svg.matchAll(/<g transform="translate\((\d+) (\d+)\)"><g class="eye ([lr])">/g)]
      .map((a) => [Number(a[1]), Number(a[2]), a[3]]);
    assert.deepEqual(anchors, [[48, 50, 'l'], [72, 50, 'r']], mood);
    const eyes = [...svg.matchAll(/<rect class="(pill|half-eye|slit-eye)" ([^>]+)\/>/g)];
    for (const name of ['pill', 'half-eye', 'slit-eye']) {
      const pair = eyes.filter((a) => a[1] === name);
      assert.equal(pair.length, 2, `${mood}: ${name}`);
      assert.equal(pair[0][2], pair[1][2], `${mood}: ${name} should be identical`);
    }
  }
});

test('inline logos are generated from the corrected mark and favicon eyes are level', async () => {
  const m = await loadMascot();
  for (const [layout, id] of [['_header.html', 'mkh'], ['_footer.html', 'mkf'], ['auth.html', 'mka']]) {
    const html = read(`web/layouts/${layout}`);
    const match = html.match(/<svg class="mascot mark"[\s\S]*?<\/svg>/);
    assert.ok(match, layout);
    assert.equal(match[0], m.mark(id), `${layout} should match the drawing used elsewhere`);
  }
  const svg = read('web/assets/img/favicon.svg');
  const rects = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)" fill="#fff"/g)]
    .map((a) => a.slice(1).map(Number));
  assert.equal(rects.length, 2);
  assert.deepEqual(rects[0].slice(1), rects[1].slice(1));
  assert.equal(rects[0][0] + rects[0][2] / 2 + rects[1][0] + rects[1][2] / 2, 120);
});

test('head gestures and expressions do not rotate or skew the eyes', () => {
  const css = read('web/assets/css/mascot.css');
  for (const line of css.split('\n').filter((l) => /^@keyframes m-(?:shake|nod|jiggle|wobble|pop|dart)\b/.test(l))) {
    assert.doesNotMatch(line, /\b(?:rotate|skew)[XY]?\s*\(/, line);
  }
  assert.doesNotMatch(css, /\.mascot[^\n{]*\.(?:eye|gz|sh|m-body)[^\n{]*\{[^}]*\b(?:rotate|skew)[XY]?\s*\(/);
  assert.match(css, /\.mascot\[data-e="confused"\] \{ --ly: -2; \}/);
});

test('dark outer rim is removed from every robot mark and the favicon', async () => {
  const m = await loadMascot();
  assert.doesNotMatch(m.mascot({ mood: 'neutral' }), /m-rim/);
  assert.doesNotMatch(m.mark('rim-check'), /m-rim/);
  for (const layout of ['_header.html', '_footer.html', 'auth.html']) {
    assert.doesNotMatch(read(`web/layouts/${layout}`), /m-rim/);
  }
  assert.doesNotMatch(read('web/assets/css/mascot.css'), /m-rim|#1f2924|#34423a/);
  assert.doesNotMatch(read('web/assets/img/favicon.svg'), /#1f2924|#34423a/);
});
