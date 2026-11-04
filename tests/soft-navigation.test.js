'use strict';
// Structural regressions for the progressively-enhanced navigation layer.
// Browser behavior is also checked against an isolated seeded application.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync, existsSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const js = path.join(root, 'web/assets/js');
const version = '20261104-googlecancel1';
const read = (p) => readFileSync(p, 'utf8');

function scripts(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? scripts(p) : e.isFile() && p.endsWith('.js') ? [p] : [];
  });
}

test('every normal layout has the same versioned app entry and page identity', () => {
  for (const name of ['public', 'auth', 'dash', 'admin']) {
    const layout = read(path.join(root, 'web/layouts', `${name}.html`));
    assert.match(layout, /<body[^>]*data-script="\{\{script\}\}"/);
    assert.ok(layout.includes(`/assets/js/app.js?v=${version}`), name);
    assert.doesNotMatch(layout, /\/assets\/js\/pages\/\{\{script\}\}/);
  }
});

test('each rendered view resolves to a reusable routed page module', () => {
  const router = read(path.join(js, 'lib/router.js'));
  for (const file of readdirSync(path.join(root, 'web/pages')).filter((x) => x.endsWith('.html'))) {
    const html = read(path.join(root, 'web/pages', file));
    const match = /^script:\s*(\S+)/m.exec(html);
    const module = match ? match[1] : file.slice(0, -5);
    const page = path.join(js, 'pages', `${module}.js`);
    assert.ok(existsSync(page), `${file}: missing ${module}`);
    assert.ok(router.includes(`../pages/${module}.js?v=${version}`), `${file}: ${module} is not routed`);
    assert.match(read(page), /export function mount\(scope\)/, `${module} is not reusable`);
  }
});

test('all local browser modules use one cache version and have valid module syntax', () => {
  const ref = /(?:\bfrom\s+|\bimport\()(['"])(\.{1,2}\/[^'"]+?\.js)(\?v=[^'"]*)?\1/g;
  for (const file of scripts(js)) {
    const content = read(file);
    for (const match of content.matchAll(ref)) {
      assert.equal(match[3], `?v=${version}`, `${path.relative(root, file)} imports ${match[2]} without the current version`);
      assert.ok(existsSync(path.resolve(path.dirname(file), match[2])), `${file}: missing ${match[2]}`);
    }
    const check = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: content, encoding: 'utf8' });
    assert.equal(check.status, 0, `${path.relative(root, file)}: ${check.stderr}`);
  }
});

test('ordinary page modules do not force a document reload', () => {
  for (const file of scripts(path.join(js, 'pages'))) {
    assert.doesNotMatch(read(file), /location\.reload\s*\(/, path.basename(file));
  }
});
