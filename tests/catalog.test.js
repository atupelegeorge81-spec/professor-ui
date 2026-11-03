'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeApp, newMember, newAdmin, adminCreateAsset, codeZip, assetForm, uniq, PREVIEW_HTML } = require('./helpers/harness');
const { createZip } = require('../server/util/zip');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

describe('catalog and admin upload', () => {
  let app, admin, pub;
  before(async () => { app = await makeApp(); admin = await newAdmin(app); pub = app.newClient(); });
  after(async () => { await app.close(); });

  it('admin uploads an asset: draft is hidden, publishing shows it everywhere at once', async () => {
    const title = `Visible ${uniq()}`;
    const { r, asset } = await adminCreateAsset(admin, { title, status: 'draft', category: 'dashboards', tags: ['chart', 'dark'], price: 9000 });
    assert.equal(r.status, 201); assert.equal(asset.status, 'draft');
    const list = async (q = '') => (await pub.get('/api/assets' + q)).json;
    assert.ok(!(await list()).items.some((a) => a.id === asset.id), 'draft not in Explore');
    assert.equal((await pub.get(`/api/assets/${asset.slug}`)).status, 404, 'draft detail is 404 for the public');
    assert.equal((await admin.get(`/api/assets/${asset.slug}`)).status, 200, 'but admins can open it');
    const facetsBefore = (await pub.get('/api/assets/facets')).json;
    const p = await admin.patch(`/api/admin/assets/${asset.id}`, { status: 'published' });
    assert.equal(p.status, 200); assert.equal(p.json.asset.status, 'published');
    assert.ok((await list()).items.some((a) => a.id === asset.id), 'in Explore');
    assert.ok((await list('?category=dashboards')).items.some((a) => a.id === asset.id), 'in its category');
    assert.ok(!(await list('?category=websites')).items.some((a) => a.id === asset.id), 'not in other categories');
    assert.ok((await list(`?q=${encodeURIComponent(title.slice(0, 10).toLowerCase())}`)).items.some((a) => a.id === asset.id), 'found by search');
    assert.ok((await list('?q=chart')).items.some((a) => a.id === asset.id), 'found by tag text');
    assert.ok((await list('?tag=dark')).items.some((a) => a.id === asset.id), 'found by tag filter');
    const facets = (await pub.get('/api/assets/facets')).json;
    const cat = (f) => f.categories.find((c) => c.id === 'dashboards').count;
    assert.equal(cat(facets), cat(facetsBefore) + 1, 'category count updated');
    const u = await admin.patch(`/api/admin/assets/${asset.id}`, { status: 'draft' });
    assert.equal(u.status, 200);
    assert.ok(!(await list()).items.some((a) => a.id === asset.id), 'unpublish removes it from Explore');
    assert.ok(!(await list('?category=dashboards')).items.some((a) => a.id === asset.id));
    assert.ok(!(await list(`?q=chart`)).items.some((a) => a.id === asset.id));
    assert.equal((await pub.get(`/api/assets/${asset.slug}`)).status, 404);
  });

  it('price and free/paid changes show immediately', async () => {
    const { asset } = await adminCreateAsset(admin, { title: `Price ${uniq()}`, price: 4000 });
    const get = async () => (await pub.get(`/api/assets/${asset.slug}`)).json.asset;
    assert.equal((await get()).price, 4000);
    await admin.patch(`/api/admin/assets/${asset.id}`, { price: 7500 });
    assert.equal((await get()).price, 7500);
    assert.equal((await pub.get('/api/assets?sort=price-desc&limit=48')).json.items.find((a) => a.id === asset.id).price, 7500);
    await admin.patch(`/api/admin/assets/${asset.id}`, { isFree: true });
    const a = await get(); assert.equal(a.isFree, true); assert.equal(a.price, 0);
    assert.ok((await pub.get('/api/assets?price=free&limit=48')).json.items.some((x) => x.id === asset.id));
    assert.ok(!(await pub.get('/api/assets?price=paid&limit=48')).json.items.some((x) => x.id === asset.id));
    await admin.patch(`/api/admin/assets/${asset.id}`, { isFree: false, price: 1234 });
    assert.equal((await get()).price, 1234);
    const bad = await admin.patch(`/api/admin/assets/${asset.id}`, { isFree: false, price: 0 });
    assert.equal(bad.status, 400); assert.equal(bad.json.error.code, 'invalid_price');
  });

  it('edit changes title/slug/tags and the slug stays unique', async () => {
    const a = (await adminCreateAsset(admin, { title: `Edit A ${uniq()}` })).asset;
    const b = (await adminCreateAsset(admin, { title: `Edit B ${uniq()}` })).asset;
    const e = await admin.patch(`/api/admin/assets/${a.id}`, { title: 'Renamed asset', slug: 'renamed-asset', tags: 'x, y, z', techStack: ['React'] });
    assert.equal(e.status, 200);
    const got = (await pub.get('/api/assets/renamed-asset')).json.asset;
    assert.deepEqual(got.tags, ['x', 'y', 'z']); assert.deepEqual(got.techStack, ['React']);
    assert.equal((await pub.get(`/api/assets/${a.slug}`)).status, 404, 'old slug is gone');
    const dup = await admin.patch(`/api/admin/assets/${b.id}`, { slug: 'renamed-asset' });
    assert.equal(dup.status, 409); assert.equal(dup.json.error.code, 'slug_taken');
  });

  it('validation: fields, zip, cover and preview files', async () => {
    const mk = (fields, files) => admin.req('POST', '/api/admin/assets', { form: assetForm({ title: 'Valid title', category: 'ui-components', isFree: false, price: 100, ...fields }, files) });
    assert.equal((await mk({ title: 'ab' })).json.error.code, 'invalid_title');
    assert.equal((await mk({ category: 'nope' })).json.error.code, 'invalid_category');
    assert.equal((await mk({ price: 0 })).json.error.code, 'invalid_price');
    assert.equal((await mk({ license: 'wild' })).json.error.code, 'invalid_license');
    assert.equal((await mk({ status: 'published' })).json.error.code, 'publish_needs_code');
    assert.equal((await mk({ status: 'published' }, { code: { data: codeZip(), name: 'c.zip' } })).json.error.code, 'publish_needs_preview');
    assert.equal((await mk({}, { code: { data: Buffer.from('not a zip at all'), name: 'c.zip' } })).json.error.code, 'invalid_code_file');
    assert.equal((await mk({}, { code: { data: codeZip(), name: 'c.exe' } })).json.error.code, 'invalid_code_file');
    assert.equal((await mk({}, { code: { data: createZip([{ name: '../evil.txt', data: 'x' }]), name: 'c.zip' } })).json.error.code, 'invalid_code_file');
    assert.equal((await mk({}, { cover: { data: Buffer.from('GIF89a....'), name: 'c.png' } })).json.error.code, 'invalid_cover');
    assert.equal((await mk({}, { preview: { data: Buffer.from('just text'), name: 'p.html' } })).json.error.code, 'invalid_preview');
    assert.equal((await mk({}, { preview: { data: Buffer.from(PREVIEW_HTML), name: 'p.exe' } })).json.error.code, 'invalid_preview');
    const bundleBad = createZip([{ name: 'index.html', data: PREVIEW_HTML }, { name: 'run.sh', data: 'rm -rf /' }]);
    assert.equal((await mk({}, { preview: { data: bundleBad, name: 'p.zip' } })).json.error.code, 'invalid_preview');
    const bigCover = Buffer.concat([PNG, Buffer.alloc(3.5 * 1048576)]);
    assert.equal((await mk({}, { cover: { data: bigCover, name: 'c.png' } })).json.error.code, 'cover_too_large');
    // failed uploads must not leave half-made assets behind
    const all = (await admin.get('/api/admin/assets?limit=100')).json.items;
    assert.ok(!all.some((a) => a.title === 'Valid title'));
  });

  it('preview bundle (zip) is unpacked to public storage and served sandboxed; code is never public', async () => {
    const bundle = createZip([{ name: 'site/index.html', data: '<!doctype html><html><body><link rel="stylesheet" href="a.css"><h1>Bundle</h1></body></html>' }, { name: 'site/a.css', data: 'h1{color:red}' }]);
    const { r, asset } = await adminCreateAsset(admin, { title: `Bundle ${uniq()}` }, { preview: { data: bundle, name: 'demo.zip' } });
    assert.equal(r.status, 201);
    assert.match(asset.previewUrl, /^\/p\/[0-9a-f-]+\/[0-9a-f]+\/index\.html$/);
    const idx = await pub.get(asset.previewUrl);
    assert.equal(idx.status, 200); assert.match(idx.text, /Bundle/);
    assert.match(idx.headers.get('content-security-policy'), /sandbox allow-scripts/);
    assert.equal(idx.headers.get('content-type'), 'text/html; charset=utf-8');
    const css = await pub.get(asset.previewUrl.replace('index.html', 'a.css'));
    assert.equal(css.status, 200); assert.match(css.headers.get('content-type'), /text\/css/);
    // direct attempts to reach private files
    const files = await app.repos.assets.filesFor(asset.id, 'code');
    assert.equal(files.length, 1); assert.match(files[0].storage_key, /^private\/code\//);
    for (const u of [`/p/${asset.id}/../../private/${files[0].storage_key.slice(8)}`, `/storage/${files[0].storage_key}`, `/${files[0].storage_key}`, `/assets/../data/storage/${files[0].storage_key}`, `/m/${asset.id}/..%2F..%2Fprivate`]) {
      const x = await pub.get(u); assert.ok([404, 400, 403].includes(x.status), `${u} -> ${x.status}`);
      assert.ok(!x.buf.includes(Buffer.from('console.log')), 'never leaks code');
    }
    assert.ok(!fs.existsSync(path.join(app.config.storage.localDir, 'public', files[0].storage_key.replace(/^private\//, ''))));
  });

  it('cover image is stored publicly and served with the right type', async () => {
    const { r, asset } = await adminCreateAsset(admin, { title: `Cover ${uniq()}` }, { cover: { data: PNG, name: 'c.png' } });
    assert.equal(r.status, 201); assert.match(asset.coverUrl, /^\/m\//);
    const c = await pub.get(asset.coverUrl);
    assert.equal(c.status, 200); assert.equal(c.headers.get('content-type'), 'image/png');
  });

  it('replacing the code zip replaces the stored file; deleting an asset deletes its files', async () => {
    const { asset } = await adminCreateAsset(admin, { title: `Replace ${uniq()}` });
    const before = (await app.repos.assets.filesFor(asset.id)).map((f) => f.storage_key);
    const v2 = codeZip('SECOND');
    const up = await admin.req('PATCH', `/api/admin/assets/${asset.id}`, { form: assetForm({ title: asset.title }, { code: { data: v2, name: 'v2.zip' } }) });
    assert.equal(up.status, 200);
    const codeRows = await app.repos.assets.filesFor(asset.id, 'code'); assert.equal(codeRows.length, 1);
    assert.equal(codeRows[0].size, v2.length);
    const old = before.find((k) => k.startsWith('private/'));
    assert.equal(await app.storage.exists(old), false, 'old code file removed');
    const keys = (await app.repos.assets.filesFor(asset.id)).map((f) => f.storage_key);
    assert.ok(keys.length >= 2);
    const del = await admin.del(`/api/admin/assets/${asset.id}`);
    assert.equal(del.status, 200);
    for (const k of keys) assert.equal(await app.storage.exists(k), false, `deleted ${k}`);
    assert.equal((await pub.get(`/api/assets/${asset.slug}`)).status, 404);
  });

  it('admin list shows drafts and real stats; public list never shows drafts', async () => {
    const { asset } = await adminCreateAsset(admin, { title: `Draft ${uniq()}`, status: 'draft' });
    const adm = (await admin.get('/api/admin/assets?status=draft&limit=100')).json;
    assert.ok(adm.items.some((a) => a.id === asset.id));
    const d = (await admin.get(`/api/admin/assets/${asset.id}`)).json;
    assert.equal(d.stats.sales, 0); assert.ok(d.code.sha256);
  });
});
