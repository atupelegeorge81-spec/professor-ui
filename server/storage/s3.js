'use strict';
// S3-compatible driver (AWS S3, Cloudflare R2, Supabase Storage, MinIO). Signs requests itself (SigV4), no SDK needed.
const { Readable } = require('node:stream');
const { signRequest, presign, sha256Hex, encPath } = require('./sigv4');
const { StorageError, checkKey } = require('./local');

class S3Storage {
  constructor(opts) {
    const { bucket, endpoint, region, accessKeyId, secretAccessKey, forcePathStyle } = opts;
    if (!bucket || !accessKeyId || !secretAccessKey) throw new Error('S3 storage needs S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY');
    this.driver = 's3'; this.bucket = bucket; this.region = region || 'auto';
    this.creds = { accessKeyId, secretAccessKey };
    this.endpoint = (endpoint || `https://s3.${this.region === 'auto' ? 'us-east-1' : this.region}.amazonaws.com`).replace(/\/$/, '');
    this.pathStyle = forcePathStyle !== false;
    this.fetch = opts.fetch || globalThis.fetch;
  }
  _url(key) {
    checkKey(key);
    const u = new URL(this.endpoint);
    if (this.pathStyle) u.pathname = `${u.pathname.replace(/\/$/, '')}/${this.bucket}/${key}`;
    else { u.hostname = `${this.bucket}.${u.hostname}`; u.pathname = `${u.pathname.replace(/\/$/, '')}/${key}`; }
    u.pathname = encPath(u.pathname);
    return u.toString();
  }
  async _req(method, key, { body, headers = {} } = {}) {
    const url = this._url(key);
    const payloadHash = body ? sha256Hex(body) : sha256Hex('');
    const signed = signRequest({ method, url, headers, payloadHash, region: this.region, ...this.creds });
    const res = await this.fetch(url, { method, headers: signed, body: body || undefined });
    return res;
  }
  async put(key, data, { contentType } = {}) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const res = await this._req('PUT', key, { body: buf, headers: { 'content-type': contentType || 'application/octet-stream', 'content-length': String(buf.length) } });
    if (!res.ok) throw new StorageError('put_failed', `S3 PUT ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return { key, size: buf.length, contentType };
  }
  async exists(key) {
    const res = await this._req('HEAD', key);
    if (res.status === 404) return false;
    if (!res.ok) throw new StorageError('head_failed', `S3 HEAD ${res.status}`);
    return true;
  }
  async getStream(key) {
    const res = await this._req('GET', key);
    if (res.status === 404) throw new StorageError('not_found', `No such file: ${key}`);
    if (!res.ok) throw new StorageError('get_failed', `S3 GET ${res.status}`);
    return { stream: Readable.fromWeb(res.body), size: Number(res.headers.get('content-length')) || null };
  }
  async get(key) {
    const res = await this._req('GET', key);
    if (res.status === 404) throw new StorageError('not_found', `No such file: ${key}`);
    if (!res.ok) throw new StorageError('get_failed', `S3 GET ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  async delete(key) {
    const res = await this._req('DELETE', key);
    if (!res.ok && res.status !== 404) throw new StorageError('delete_failed', `S3 DELETE ${res.status}`);
  }
  async getSignedUrl(key, { expiresIn = 60, filename } = {}) {
    const extraQuery = filename ? { 'response-content-disposition': `attachment; filename="${String(filename).replace(/"/g, '')}"` } : {};
    return presign({ url: this._url(key), expires: expiresIn, region: this.region, ...this.creds, extraQuery });
  }
  async health() {
    const key = `private/.health-${process.pid}`;
    await this.put(key, 'ok'); const ok = (await this.get(key)).toString() === 'ok'; await this.delete(key);
    return { ok, driver: 's3', detail: `${this.endpoint}/${this.bucket}` };
  }
}
module.exports = { S3Storage };
