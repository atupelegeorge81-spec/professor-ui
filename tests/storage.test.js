'use strict';
// The same storage contract is run against every driver that can run here: local disk and an S3-compatible server.
// The S3 driver is tested against tests/helpers/fake-s3.js, which verifies AWS Signature V4 with its own code.
// It has NOT been run against a real bucket from this build environment (no network to one). See README.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const fakeS3 = require('./helpers/fake-s3');
const { create } = require('../server/storage');
const { build } = require('../server/config');
const sigv4 = require('../server/storage/sigv4');
const { verifyToken, signToken } = require('../server/util/crypto');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const drain = async (stream) => { const c = []; for await (const x of stream) c.push(x); return Buffer.concat(c); };

const drivers = [];
drivers.push({
  name: 'local',
  async setup() { this.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pui-st-')); this.secret = 'x'.repeat(40); this.storage = create(build({ __noEnvFile: true, NODE_ENV: 'test', DATA_DIR: path.join(this.tmp, 'd'), STORAGE_LOCAL_DIR: path.join(this.tmp, 's'), SESSION_SECRET: 'x'.repeat(40) })); },
  async teardown() { fs.rmSync(this.tmp, { recursive: true, force: true }); },
});
drivers.push({
  name: 's3 (local fake server)',
  async setup() { this.fake = await fakeS3.create().start(); this.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pui-st-')); this.storage = create(build({ __noEnvFile: true, NODE_ENV: 'test', DATA_DIR: path.join(this.tmp, 'd'), SESSION_SECRET: 'x'.repeat(40), ...this.fake.env() })); },
  async teardown() { await this.fake.stop(); fs.rmSync(this.tmp, { recursive: true, force: true }); },
});

for (const d of drivers) {
  describe(`storage contract: ${d.name}`, () => {
    before(() => d.setup()); after(() => d.teardown());

    it('put / exists / get / getStream round-trip with identical bytes', async () => {
      const s = d.storage; const data = crypto.randomBytes(300000);
      const key = `private/code/${crypto.randomUUID()}/file name (1).zip`;
      assert.equal(await s.exists(key), false);
      await s.put(key, data, { contentType: 'application/zip' });
      assert.equal(await s.exists(key), true);
      assert.equal(sha(await s.get(key)), sha(data));
      const { stream, size } = await s.getStream(key);
      assert.equal(size, data.length); assert.equal(sha(await drain(stream)), sha(data));
    });

    it('overwrite replaces, delete removes, deleting a missing key is fine', async () => {
      const s = d.storage; const key = `public/previews/${crypto.randomUUID()}/index.html`;
      await s.put(key, 'one'); await s.put(key, 'two!');
      assert.equal((await s.get(key)).toString(), 'two!');
      await s.delete(key); assert.equal(await s.exists(key), false);
      await s.delete(key);
      await assert.rejects(() => s.get(key), (e) => e.code === 'not_found');
      await assert.rejects(() => s.getStream(key), (e) => e.code === 'not_found');
    });

    it('only private/ and public/ keys are accepted; traversal is rejected', async () => {
      const s = d.storage;
      for (const k of ['etc/passwd', '../x', 'private/../../x', '/private/x', 'other/x', '', 'private\0/x', 'private//x', 'private/./x', 'private\\x']) {
        await assert.rejects(() => s.put(k, 'x'), (e) => e.code === 'bad_key' || /key/i.test(e.message), `put ${JSON.stringify(k)}`);
      }
    });

    it('unicode and awkward characters in keys survive', async () => {
      const s = d.storage; const key = `public/previews/${crypto.randomUUID()}/ñandú & café +x=1.html`;
      await s.put(key, 'hi'); assert.equal((await s.get(key)).toString(), 'hi'); assert.equal(await s.exists(key), true);
    });

    it('signed URL fetches the exact bytes with a download filename', async () => {
      const s = d.storage; const data = crypto.randomBytes(50000); const key = `private/code/${crypto.randomUUID()}/a.zip`;
      await s.put(key, data);
      const url = await s.getSignedUrl(key, { expiresIn: 60, filename: 'my-asset.zip' });
      if (d.name === 'local') {
        // The local driver's links are served by the app itself (route tested in commerce.test.js); here we check the token.
        const m = /\/storage\/signed\/(.+)$/.exec(url); assert.ok(m, url);
        const p = verifyToken(d.secret, m[1]); assert.equal(p.k, key); assert.equal(p.fn, 'my-asset.zip');
        return;
      }
      const res = await fetch(url);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-disposition') || '', /attachment; filename="my-asset\.zip"/);
      assert.equal(sha(Buffer.from(await res.arrayBuffer())), sha(data));
    });

    it('a tampered signed URL is refused', async () => {
      const s = d.storage; const key = `private/code/${crypto.randomUUID()}/a.zip`;
      await s.put(key, 'secret');
      const url = await s.getSignedUrl(key, { expiresIn: 60 });
      if (d.name === 'local') {
        const tok = /\/signed\/(.+)$/.exec(url)[1];
        assert.equal(verifyToken(d.secret, tok.slice(0, -2) + (tok.endsWith('00') ? '11' : '00')), null);
        assert.equal(verifyToken('another-secret', tok), null);
        assert.equal(verifyToken(d.secret, signToken(d.secret, { k: key, exp: Date.now() - 1 })), null, 'expired');
        return;
      }
      const bad = url.slice(0, -2) + (url.endsWith('00') ? '11' : '00');
      const res = await fetch(bad); assert.ok([403, 404].includes(res.status), `status ${res.status}`);
      await res.arrayBuffer();
      const other = d.name.startsWith('s3') ? url.replace(/\/private\/code\/[^/]+\//, '/private/code/other/') : url.replace(/\/signed\/[^.]+/, '/signed/AAAA');
      const r2 = await fetch(other); assert.ok([403, 404].includes(r2.status)); await r2.arrayBuffer();
    });

    it('health() round-trips', async () => { const h = await d.storage.health(); assert.equal(h.ok, true); });
  });
}

describe('s3 driver against the fake server: signing details', () => {
  let fake, st;
  before(async () => { fake = await fakeS3.create().start(); st = create(build({ __noEnvFile: true, NODE_ENV: 'test', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pui-d-')), SESSION_SECRET: 'x'.repeat(40), ...fake.env() })); });
  after(() => fake.stop());

  it('every request is signed and accepted by an independent verifier', async () => {
    await st.put('private/a/b.zip', 'x'); await st.exists('private/a/b.zip'); await st.get('private/a/b.zip'); await st.delete('private/a/b.zip');
    assert.ok(fake.log.length >= 4); assert.ok(fake.log.every((l) => l.ok && l.auth === 'header'), JSON.stringify(fake.log.filter((l) => !l.ok)));
  });

  it('wrong secret or access key is rejected with a clear error', async () => {
    const wrong = create(build({ __noEnvFile: true, NODE_ENV: 'test', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pui-d-')), SESSION_SECRET: 'x'.repeat(40), ...fake.env(), S3_SECRET_ACCESS_KEY: 'nope' }));
    await assert.rejects(() => wrong.put('private/x', 'x'), /403/);
    const h = await wrong.health().catch((e) => ({ ok: false, err: e.message })); assert.equal(h.ok, false);
  });

  it('a presigned URL stops working once it has expired', async () => {
    let clock = Date.now();
    const f2 = await fakeS3.create({ now: () => clock }).start();
    try {
      const s2 = create(build({ __noEnvFile: true, NODE_ENV: 'test', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pui-d-')), SESSION_SECRET: 'x'.repeat(40), ...f2.env() }));
      await s2.put('private/z.zip', 'zzz');
      const url = await s2.getSignedUrl('private/z.zip', { expiresIn: 30 });
      assert.equal((await fetch(url)).status, 200);
      clock += 31 * 1000;
      assert.equal((await fetch(url)).status, 403);
    } finally { await f2.stop(); }
  });

  it('unsigned requests to the bucket are refused', async () => {
    const r = await fetch(`${fake.endpoint}/${fake.bucket}/private/a.zip`); assert.equal(r.status, 403);
  });

  it('virtual-hosted style (S3_FORCE_PATH_STYLE=false) builds bucket.host URLs', () => {
    const s = create(build({ __noEnvFile: true, NODE_ENV: 'test', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pui-d-')), SESSION_SECRET: 'x'.repeat(40), STORAGE_DRIVER: 's3', S3_BUCKET: 'mybucket', S3_ENDPOINT: 'https://s3.eu-west-1.amazonaws.com', S3_REGION: 'eu-west-1', S3_ACCESS_KEY_ID: 'a', S3_SECRET_ACCESS_KEY: 'b', S3_FORCE_PATH_STYLE: 'false' }));
    assert.equal(s._url('private/a b.zip'), 'https://mybucket.s3.eu-west-1.amazonaws.com/private/a%20b.zip');
  });

  it('missing configuration fails at start-up with the variable names', () => {
    assert.throws(() => create(build({ __noEnvFile: true, NODE_ENV: 'test', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pui-d-')), SESSION_SECRET: 'x'.repeat(40), STORAGE_DRIVER: 's3' })), /S3_BUCKET/);
    assert.throws(() => create(build({ __noEnvFile: true, NODE_ENV: 'test', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pui-d-')), SESSION_SECRET: 'x'.repeat(40), STORAGE_DRIVER: 'ftp' })), /STORAGE_DRIVER/);
  });
});

describe('SigV4 known-answer tests (examples published in the AWS S3 documentation)', () => {
  const creds = { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
  it('GET object with Range header', () => {
    const h = sigv4.signRequest({ method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/test.txt', headers: { range: 'bytes=0-9' }, payloadHash: sigv4.sha256Hex(''), region: 'us-east-1', date: new Date('2013-05-24T00:00:00Z'), ...creds });
    assert.match(h.Authorization, /SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
  });
  it('PUT object', () => {
    const body = 'Welcome to Amazon S3.';
    const h = sigv4.signRequest({ method: 'PUT', url: 'https://examplebucket.s3.amazonaws.com/test%24file.text', headers: { date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' }, payloadHash: sigv4.sha256Hex(body), region: 'us-east-1', date: new Date('2013-05-24T00:00:00Z'), ...creds });
    assert.match(h.Authorization, /Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd$/);
  });
  it('presigned GET URL', () => {
    const u = sigv4.presign({ url: 'https://examplebucket.s3.amazonaws.com/test.txt', expires: 86400, region: 'us-east-1', date: new Date('2013-05-24T00:00:00Z'), ...creds });
    assert.match(u, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
  });
});
