'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { makeApp, newAdmin, newMember, PNG_1X1 } = require('./helpers/harness');
const { createZip, listEntries, readEntry } = require('../server/util/zip');
const { SEED_COPY_EDITS, applyEdits, updateCodeZip, syncSeedCopy } = require('../seed/sync-copy');

const OLD_MAGNETIC = 'These buttons feel the pull of your pointer.';
const NEW_MAGNETIC = 'Move your pointer over each button to see the magnetic hover effect.';

function zipEntry(data, name) {
  const entry = listEntries(data).find((item) => item.name === name);
  assert.ok(entry, `missing ZIP entry: ${name}`);
  return readEntry(data, entry, 8 * 1048576).toString('utf8');
}

async function magneticAsset(app, admin, { demo = true } = {}) {
  const preview = Buffer.from(`<!doctype html><html><body><h1>Move closer.</h1><p>${OLD_MAGNETIC}</p></body></html>`);
  const code = createZip([
    { name: 'index.html', data: `<!doctype html><html><body><h1>Move closer.</h1><p>${OLD_MAGNETIC}</p></body></html>` },
    { name: 'style.css', data: 'body{color:#123}' },
    { name: 'README.md', data: 'Keep this README exactly.' },
  ]);
  const fields = { title: 'Magnetic Cursor', slug: 'magnetic-cursor', category: 'ui-components', summary: 'A sample component', description: 'Sample details', tags: [], techStack: ['JS'], license: 'standard', isFree: true, price: 0, accent: 'violet', status: 'published' };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  form.append('code', new Blob([code]), 'magnetic-cursor.zip');
  form.append('preview', new Blob([preview]), 'index.html');
  form.append('cover', new Blob([PNG_1X1]), 'cover.png');   // every published item needs a cover
  const response = await admin.req('POST', '/api/admin/assets', { form });
  assert.equal(response.status, 201, response.text);
  const asset = response.json.asset;
  if (demo) await app.repos.assets.update(asset.id, { is_demo: true });
  return asset;
}

test('stored sample copy sync updates preview and ZIP once while preserving ownership and reviews', async () => {
  const app = await makeApp();
  try {
    const admin = await newAdmin(app);
    const member = await newMember(app, { name: 'Sample Owner' });
    const created = await magneticAsset(app, admin);
    assert.equal((await member.c.post(`/api/assets/${created.slug}/claim`)).status, 200);
    assert.equal((await member.c.post(`/api/assets/${created.slug}/reviews`, { rating: 5, body: 'Keep this review.' })).status, 201);

    const before = await app.repos.assets.bySlug(created.slug);
    const beforePreview = await app.repos.assets.latestFile(before.id, 'preview');
    const beforeCode = await app.repos.assets.latestFile(before.id, 'code');
    assert.equal(before.owners, 1);
    assert.equal(before.ratingCount, 1);

    const result = await syncSeedCopy(app);
    assert.ok(result.updated.includes('magnetic-cursor'));

    const after = await app.repos.assets.bySlug(created.slug);
    const afterPreview = await app.repos.assets.latestFile(after.id, 'preview');
    const afterCode = await app.repos.assets.latestFile(after.id, 'code');
    assert.equal(after.id, before.id);
    assert.equal(after.owners, 1);
    assert.equal(after.ratingCount, 1);
    assert.notEqual(afterPreview.storage_key, beforePreview.storage_key);
    assert.notEqual(afterCode.storage_key, beforeCode.storage_key);

    const previewHtml = (await app.storage.get(afterPreview.storage_key)).toString('utf8');
    assert.ok(previewHtml.includes(NEW_MAGNETIC));
    assert.ok(previewHtml.includes('<h1>Magnetic buttons</h1>'));
    assert.ok(!previewHtml.includes(OLD_MAGNETIC));
    const codeData = await app.storage.get(afterCode.storage_key);
    assert.ok(zipEntry(codeData, 'index.html').includes(NEW_MAGNETIC));
    assert.ok(zipEntry(codeData, 'index.html').includes('<h1>Magnetic buttons</h1>'));
    assert.equal(zipEntry(codeData, 'style.css'), 'body{color:#123}');
    assert.equal(zipEntry(codeData, 'README.md'), 'Keep this README exactly.');

    const second = await syncSeedCopy(app);
    assert.ok(!second.updated.includes('magnetic-cursor'));
    assert.equal((await app.repos.assets.latestFile(after.id, 'preview')).storage_key, afterPreview.storage_key);
    assert.equal((await app.repos.assets.latestFile(after.id, 'code')).storage_key, afterCode.storage_key);
    const final = await app.repos.assets.bySlug(created.slug);
    assert.equal(final.owners, 1);
    assert.equal(final.ratingCount, 1);
  } finally {
    await app.close();
  }
});

test('stored sample copy sync never edits a non-demo asset with the same slug and old text', async () => {
  const app = await makeApp();
  try {
    const admin = await newAdmin(app);
    const created = await magneticAsset(app, admin, { demo: false });
    const before = await app.repos.assets.latestFile(created.id, 'preview');
    const result = await syncSeedCopy(app);
    assert.ok(result.skipped.includes('magnetic-cursor'));
    assert.ok(!result.updated.includes('magnetic-cursor'));
    const after = await app.repos.assets.latestFile(created.id, 'preview');
    assert.equal(after.storage_key, before.storage_key);
    assert.ok((await app.storage.get(after.storage_key)).toString('utf8').includes(OLD_MAGNETIC));
  } finally {
    await app.close();
  }
});

test('Launchpad edits cover the audited copy and example-metrics label without duplicating on a second pass', () => {
  const old = [
    '<h1>Ship your product <em>this week</em>.</h1>',
    '<p>Launchpad gives small teams the deploys, analytics and feedback loop they need, without the setup.</p>',
    '<div class="main"><div class="kpis">',
    '<h3>Safe by default</h3><h3>Plays well</h3><h3>Fast everywhere</h3>',
    '.main{flex:1;padding:20px}.kpis{display:grid}',
  ].join('\n');
  const first = applyEdits(old, SEED_COPY_EDITS['launchpad-landing']);
  assert.equal(first.changed, true);
  for (const expected of ['Deploy and track your product', 'Deploy from GitHub', 'Example metrics', 'Backups and role-based access', 'Integrations', 'Global edge caching', '.sample-label{display:block']) {
    assert.ok(first.text.includes(expected), expected);
  }
  const second = applyEdits(first.text, SEED_COPY_EDITS['launchpad-landing']);
  assert.equal(second.changed, false);
  assert.equal(second.text.match(/Example metrics/g).length, 1);
  assert.equal(second.text.match(/\.sample-label\{/g).length, 1);
});

test('additional sample edits are exact, idempotent and update script.js inside source ZIPs', () => {
  const cases = [
    ['pricing-toggle', '<h1>Simple pricing</h1><p class="sub">Start free. Upgrade when you grow.</p>', '<h1>Pricing plans</h1>'],
    ['aurora-folio', '<p class="chip"><span></span>Open for freelance work</p><h1>Nia Kimaro builds fast, friendly web apps.</h1><p>A classroom tool that teachers actually like.</p>', 'Sample portfolio'],
  ];
  for (const [slug, before, expected] of cases) {
    const first = applyEdits(before, SEED_COPY_EDITS[slug]);
    assert.equal(first.changed, true, slug);
    assert.ok(first.text.includes(expected), `${slug}: ${expected}`);
    assert.equal(applyEdits(first.text, SEED_COPY_EDITS[slug]).changed, false, `${slug} second pass`);
  }

  const original = createZip([
    { name: 'script.js', data: 'Currently: making payments feel simple.\n<span class="d">replies within a day</span>' },
    { name: 'index.html', data: '<!doctype html><title>Terminal</title>' },
    { name: 'README.md', data: 'Preserve this file.' },
  ]);
  const updated = updateCodeZip(original, SEED_COPY_EDITS['terminal-folio']);
  assert.ok(updated);
  assert.ok(zipEntry(updated, 'script.js').includes('Currently: building a payments dashboard.'));
  assert.ok(zipEntry(updated, 'script.js').includes('sample contact information'));
  assert.equal(zipEntry(updated, 'index.html'), '<!doctype html><title>Terminal</title>');
  assert.equal(zipEntry(updated, 'README.md'), 'Preserve this file.');
  assert.equal(updateCodeZip(updated, SEED_COPY_EDITS['terminal-folio']), null);
});
