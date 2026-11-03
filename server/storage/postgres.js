'use strict';
// Small installations can persist private ZIPs and public preview files in the
// same isolated PostgreSQL database as the catalog. This avoids relying on an
// ephemeral application filesystem. For large catalogs, use S3/R2 instead.
const { Readable } = require('node:stream');
const { signToken } = require('../util/crypto');
const { StorageError, checkKey } = require('./local');

class PostgresStorage {
  constructor({ db, secret, appUrl }) {
    if (!db || db.dialect !== 'postgres') throw new Error('STORAGE_DRIVER=postgres requires a PostgreSQL DATABASE_URL');
    this.driver = 'postgres'; this.db = db; this.secret = secret; this.appUrl = appUrl;
  }
  async put(key, data, { contentType } = {}) {
    checkKey(key);
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    await this.db.run(`INSERT INTO storage_objects (storage_key,data,content_type,updated_at) VALUES (?,?,?,?)
      ON CONFLICT (storage_key) DO UPDATE SET data=EXCLUDED.data, content_type=EXCLUDED.content_type, updated_at=EXCLUDED.updated_at`,
    [key, buf, contentType || 'application/octet-stream', new Date().toISOString()]);
    return { key, size: buf.length, contentType };
  }
  async exists(key) {
    checkKey(key);
    return !!(await this.db.get('SELECT storage_key FROM storage_objects WHERE storage_key = ?', [key]));
  }
  async get(key) {
    checkKey(key);
    const row = await this.db.get('SELECT data FROM storage_objects WHERE storage_key = ?', [key]);
    if (!row) throw new StorageError('not_found', `No such file: ${key}`);
    return Buffer.from(row.data);
  }
  async getStream(key) {
    const data = await this.get(key);
    return { stream: Readable.from([data]), size: data.length };
  }
  async delete(key) {
    checkKey(key);
    await this.db.run('DELETE FROM storage_objects WHERE storage_key = ?', [key]);
  }
  async getSignedUrl(key, { expiresIn = 60, filename } = {}) {
    checkKey(key);
    return `${this.appUrl}/storage/signed/${signToken(this.secret, { k: key, fn: filename || null, exp: Date.now() + expiresIn * 1000 })}`;
  }
  async health() {
    await this.db.get('SELECT storage_key FROM storage_objects LIMIT 1');
    return { ok: true, driver: 'postgres', detail: 'Private and public objects stored in PostgreSQL' };
  }
}
module.exports = { PostgresStorage };
