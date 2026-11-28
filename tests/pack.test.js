'use strict';
const { describe, it, before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { makeApp, newMember, newAdmin, uniq, PNG_1X1 } = require('./helpers/harness');
const { createZip, listEntries } = require('../server/util/zip');
const pack = require('../server/services/pack');

const HTML = '<!doctype html><html><head><title>Neon Folio</title></head><body><div>hi</div><script src="app.js"></script></body></html>';
const mk = (files) => createZip(files.map(([name, data]) => ({ name, data })));
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(400)]);
const names = (buf) => listEntries(buf).filter((e) => !e.isDir).map((e) => e.name).sort();

describe('pack scanner: finds things by role, not by fixed names', () => {
  it('demo/ folder is the demo and stays out of the customer download; cover and license are found', () => {
    const { report, plan } = pack.scan(mk([['demo/index.html', HTML], ['demo/app.js', 'x'], ['src/main.js', 'x'], ['LICENSE', 'MIT'], ['cover.mp4', MP4], ['README.md', '# Neon Folio\n\nA dark neon portfolio for developers who ship things.']]));
    assert.equal(report.ok, true);
    assert.deepEqual([report.demo.dir, report.demo.entry, report.demo.partOfDownload], ['demo/', 'index.html', false]);
    assert.equal(report.cover.kind, 'video'); assert.equal(report.license.path, 'LICENSE');
    assert.deepEqual(names(pack.build(plan).code), ['LICENSE', 'README.md', 'src/main.js']);
    assert.equal(report.meta.title, 'Neon Folio');
  });
  it('a wrapper folder is peeled off, and a project with index.html at the top is its own demo and is fully downloadable', () => {
    const { report, plan } = pack.scan(mk([['proj/index.html', HTML], ['proj/css/s.css', 'a{}'], ['proj/js/a.js', 'x'], ['proj/node_modules/x/y.js', 'junk'], ['proj/.git/HEAD', 'ref']]));
    assert.equal(report.demo.partOfDownload, true); assert.equal(report.root, 'proj/');
    assert.deepEqual(names(pack.build(plan).code), ['css/s.css', 'index.html', 'js/a.js']);
    assert.ok(report.junk >= 2);
  });
  it('a source project with a built dist/ uses dist/ as the demo and still ships everything', () => {
    const { report } = pack.scan(mk([['src/main.jsx', 'x'], ['package.json', JSON.stringify({ name: 'cool-kit', dependencies: { react: '1' } })], ['dist/index.html', HTML], ['dist/a.js', 'x']]));
    assert.equal(report.demo.dir, 'dist/'); assert.equal(report.demo.partOfDownload, true); assert.ok(report.meta.techStack.includes('React'));
  });
  it('pack.json overrides the guess; an unreadable demo location is reported, not hidden', () => {
    const a = pack.scan(mk([['site/pages/home/index.html', HTML], ['site/a.css', 'x'], ['pack.json', JSON.stringify({ demo: 'site/pages/home/', title: 'Manual', tags: ['a', 'b'] })]]));
    assert.equal(a.report.demo.entry, 'index.html'); assert.equal(a.report.meta.title, 'Manual'); assert.deepEqual(a.report.meta.tags, ['a', 'b']);
    const b = pack.scan(mk([['readme.md', 'x'], ['assets/i.png', 'x']]));
    assert.equal(b.report.ok, false); assert.match(b.report.errors[0], /No demo page/);
  });
  it('unsafe paths and non-zips are refused', () => {
    assert.throws(() => pack.scan(Buffer.from('nope')), /not a valid ZIP/);
    assert.throws(() => pack.scan(mk([['../evil.js', 'x'], ['index.html', HTML]])), /unsafe path/);
  });
});

describe('one-zip upload through the admin API', () => {
  let app, admin, pub;
  before(async () => { app = await makeApp(); admin = await newAdmin(app); pub = app.newClient(); });
  after(async () => { await app.close(); });
  const send = (method, url, zipBuf, fields = {}) => {
    const f = new FormData(); for (const [k, v] of Object.entries({ category: 'websites', price: '9000', isFree: 'false', ...fields })) f.append(k, String(v));
    f.append('pack', new Blob([zipBuf]), 'pack.zip'); return admin.req(method, url, { form: f });
  };
  const good = (extra = []) => mk([['demo/index.html', HTML], ['demo/app.js', 'console.log(1)'], ['src/main.js', 'export const a = 1;'], ['LICENSE', 'MIT'], ['README.md', `# Pack ${uniq()}\n\nA pack with enough words to be a summary line.`], ...extra]);

  it('creates a draft from one zip: details are filled in, demo is public-sandboxed, the customer zip has no demo', async () => {
    const r = await send('POST', '/api/admin/assets', good());
    assert.equal(r.status, 201, r.text);
    const a = r.json.asset; assert.equal(a.status, 'draft'); assert.ok(a.title.startsWith('Pack ')); assert.ok(a.previewUrl);
    const d = (await admin.get(`/api/admin/assets/${a.id}`)).json;
    assert.equal(d.pack.demo.dir, 'demo/'); assert.equal(d.pack.code.files, 3);
    assert.equal((await pub.get(a.previewUrl)).status, 200);
    const zipRow = d.code; assert.ok(zipRow.size > 0);
  });
  it('without a cover in the pack the item cannot be published; the admin is told why (no Chromium here)', async () => {
    const r = await send('POST', '/api/admin/assets', good());
    const a = r.json.asset; assert.ok(['pending', 'failed'].includes(a.coverStatus));
    const p = await admin.patch(`/api/admin/assets/${a.id}`, { status: 'published' });
    assert.equal(p.status, 400); assert.equal(p.json.error.code, 'publish_needs_cover');
    const g = await admin.get(`/api/admin/assets/${a.id}`); assert.match(g.json.asset.coverNote || '', /cover|Chromium|switched off/i);
  });
  it('a cover.png in the pack is used and the item publishes at once; a cover.mp4 is served with Range support', async () => {
    const r = await send('POST', '/api/admin/assets', good([['cover.png', PNG_1X1]]), { status: 'published' });
    assert.equal(r.status, 201, r.text); const a = r.json.asset; assert.equal(a.status, 'published'); assert.ok(a.coverUrl); assert.equal(a.coverStatus, 'ready');
    assert.ok((await pub.get('/api/assets')).json.items.some((x) => x.id === a.id));
    const v = await send('POST', '/api/admin/assets', good([['cover.mp4', MP4]]), { status: 'published' });
    assert.equal(v.status, 201, v.text); assert.ok(v.json.asset.coverVideoUrl);
    const url = v.json.asset.coverVideoUrl;
    const full = await pub.get(url); assert.equal(full.status, 200); assert.equal(full.headers.get('accept-ranges'), 'bytes'); assert.equal(full.headers.get('content-type'), 'video/mp4');
    const part = await pub.get(url, { headers: { range: 'bytes=0-99' } });
    assert.equal(part.status, 206); assert.equal(part.buf.length, 100); assert.equal(part.headers.get('content-range'), `bytes 0-99/${full.buf.length}`);
    assert.equal((await pub.get(url, { headers: { range: 'bytes=999999-' } })).status, 416);
  });
  it('a pack with no demo and no cover is refused with a plain reason; a bad file never leaves a half-made item', async () => {
    const before = (await admin.get('/api/admin/assets?limit=100')).json.total;
    const r = await send('POST', '/api/admin/assets', mk([['readme.md', 'x'], ['a.txt', 'y']]));
    assert.equal(r.status, 400); assert.match(r.json.error.message, /No demo page/);
    const r2 = await send('POST', '/api/admin/assets', Buffer.from('not a zip'));
    assert.equal(r2.status, 400);
    assert.equal((await admin.get('/api/admin/assets?limit=100')).json.total, before);
  });
  it('replacing the pack on an item swaps code, demo and cover; the customer download never contains the demo', async () => {
    const m = await newMember(app);
    const r = await send('POST', '/api/admin/assets', good([['cover.png', PNG_1X1]]), { isFree: 'true', status: 'published' });
    const a = r.json.asset; assert.equal((await m.c.post(`/api/assets/${a.slug}/claim`)).status, 200);
    const dl = await m.c.get(`/api/assets/${a.slug}/download`); assert.equal(dl.status, 200);
    assert.deepEqual(names(dl.buf), ['LICENSE', 'README.md', 'src/main.js']);
    const up = await send('PATCH', `/api/admin/assets/${a.id}`, mk([['demo/index.html', HTML], ['code/new.js', 'x'], ['cover.png', PNG_1X1]]));
    assert.equal(up.status, 200, up.text);
    const dl2 = await m.c.get(`/api/assets/${a.slug}/download`); assert.deepEqual(names(dl2.buf), ['code/new.js']);
  });
  it('admins can list drafts on request; the public and members never can', async () => {
    const r = await send('POST', '/api/admin/assets', good()); const a = r.json.asset;
    assert.ok((await admin.get('/api/assets?drafts=1&limit=48')).json.items.some((x) => x.id === a.id));
    assert.ok(!(await admin.get('/api/assets?limit=48')).json.items.some((x) => x.id === a.id));
    assert.ok(!(await pub.get('/api/assets?drafts=1&limit=48')).json.items.some((x) => x.id === a.id));
    const m = await newMember(app); assert.ok(!(await m.c.get('/api/assets?drafts=1&limit=48')).json.items.some((x) => x.id === a.id));
  });
});

// A card with a cover video must always mount that video. An earlier version hid
// the clip behind a poster image, and since the catalog has no poster copy the
// video was never rendered at all. Checked at the source: preview.js is an ES module.
test('a card with a cover video always mounts the video, poster or not', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../web/assets/js/lib/preview.js'), 'utf8');
  const branch = src.split('\n').find((l) => l.includes('if (!live && a.coverVideoUrl'));
  assert.ok(branch, 'the cover-video branch must exist');
  assert.match(branch, /<video class="pv-video"/, 'the video element is always rendered');
  assert.doesNotMatch(branch, /a\.coverVideoUrl && a\.coverUrl/, 'a missing poster must not hide the video');
});
