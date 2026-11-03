'use strict';
// Local disk driver. Layout: <root>/private/... (code, never served directly) and <root>/public/... (previews, covers).
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { signToken } = require('../util/crypto');

class StorageError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

/** One key rule for every driver: private/... or public/..., no empty, "." or ".." segments, no NUL or backslash. */
function checkKey(key) {
  if (typeof key !== 'string' || !/^(private|public)\//.test(key) || /[\0\\]/.test(key) || key.length > 900) throw new StorageError('bad_key', 'Storage keys must start with private/ or public/');
  for (const seg of key.split('/')) if (seg === '' || seg === '.' || seg === '..') throw new StorageError('bad_key', 'Invalid storage key');
  return key;
}

class LocalStorage {
  constructor({ root, secret, appUrl }) {
    this.driver = 'local'; this.root = root; this.secret = secret; this.appUrl = appUrl;
    fs.mkdirSync(path.join(root, 'private'), { recursive: true });
    fs.mkdirSync(path.join(root, 'public'), { recursive: true });
  }
  _path(key) {
    checkKey(key);
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new StorageError('bad_key', 'Invalid storage key');
    return full;
  }
  async put(key, data, { contentType } = {}) {
    const full = this._path(key);
    await fs.promises.mkdir(path.dirname(full), { recursive: true });
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const tmp = `${full}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmp, buf);
    await fs.promises.rename(tmp, full);
    return { key, size: buf.length, contentType };
  }
  async exists(key) { try { await fs.promises.access(this._path(key)); return true; } catch (e) { if (e instanceof StorageError) throw e; return false; } }
  async get(key) {
    try { return await fs.promises.readFile(this._path(key)); } catch (e) { if (e.code === 'ENOENT') throw new StorageError('not_found', `No such file: ${key}`); throw e; }
  }
  async getStream(key) {
    const full = this._path(key);
    let st; try { st = await fs.promises.stat(full); } catch { throw new StorageError('not_found', `No such file: ${key}`); }
    return { stream: fs.createReadStream(full), size: st.size };
  }
  async delete(key) {
    const full = this._path(key);
    try { await fs.promises.unlink(full); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    // Tidy up: remove now-empty folders, but never the private/ or public/ roots.
    const roots = [path.join(this.root, 'private'), path.join(this.root, 'public')];
    for (let dir = path.dirname(full); !roots.includes(dir) && dir.startsWith(this.root + path.sep); dir = path.dirname(dir)) {
      try { await fs.promises.rmdir(dir); } catch { break; }
    }
  }
  /** A short-lived URL served by this app (/storage/signed/<token>). */
  async getSignedUrl(key, { expiresIn = 60, filename } = {}) {
    this._path(key);
    return `${this.appUrl}/storage/signed/${signToken(this.secret, { k: key, fn: filename || null, exp: Date.now() + expiresIn * 1000 })}`;
  }
  async health() {
    const key = `private/.health-${process.pid}`;
    await this.put(key, 'ok'); const ok = (await this.get(key)).toString() === 'ok'; await this.delete(key);
    return { ok, driver: 'local', detail: this.root };
  }
}
module.exports = { LocalStorage, StorageError, Readable, checkKey };
