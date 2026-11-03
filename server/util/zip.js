'use strict';
// Minimal ZIP reader/writer on node:zlib (stored + deflate). Used to validate uploaded code zips,
// extract preview bundles safely, show the code viewer file list, and build the seed zips.
const zlib = require('node:zlib');

const SIG_EOCD = 0x06054b50, SIG_CEN = 0x02014b50, SIG_LOC = 0x04034b50;

function isZip(buf) { return Buffer.isBuffer(buf) && buf.length > 22 && buf.readUInt32LE(0) === SIG_LOC; }

/** Returns [{name, size, csize, method, offset, isDir}]. Throws on malformed archives. */
function listEntries(buf) {
  if (!isZip(buf)) throw new Error('Not a ZIP file.');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP is damaged (no central directory).');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== SIG_CEN) throw new Error('ZIP is damaged (bad entry).');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nlen);
    out.push({ name, size, csize, method, offset, isDir: name.endsWith('/'), encrypted: !!(flags & 1) });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

function readEntry(buf, e, maxBytes = 50 * 1024 * 1024) {
  if (e.encrypted) throw new Error('Encrypted ZIP entries are not supported.');
  if (e.size > maxBytes) throw new Error('A file inside the ZIP is too large.');
  const p = e.offset;
  if (buf.readUInt32LE(p) !== SIG_LOC) throw new Error('ZIP is damaged (bad local header).');
  const nlen = buf.readUInt16LE(p + 26), xlen = buf.readUInt16LE(p + 28);
  const start = p + 30 + nlen + xlen;
  const raw = buf.subarray(start, start + e.csize);
  if (e.method === 0) return Buffer.from(raw);
  if (e.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: maxBytes });
  throw new Error('Unsupported ZIP compression method.');
}

/** A safe relative path, or null when the name is a zip-slip / absolute / hidden-system path. */
function safeName(name) {
  const n = name.replace(/\\/g, '/');
  if (!n || n.startsWith('/') || /^[a-zA-Z]:/.test(n) || n.includes('\0')) return null;
  const parts = n.split('/').filter((x) => x !== '');
  if (!parts.length || parts.some((x) => x === '..' || x === '.')) return null;
  if (parts[0] === '__MACOSX' || parts.some((x) => x === '.DS_Store')) return 'skip';
  return parts.join('/');
}

function crc32(buf) { return zlib.crc32(buf) >>> 0; }

/** files: [{name, data(Buffer|string)}] -> Buffer. Deflates when it helps. Deterministic (fixed date). */
function createZip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  const dosTime = 0, dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const f of files) {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const name = Buffer.from(f.name, 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(SIG_LOC, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6); lh.writeUInt16LE(useDeflate ? 8 : 0, 8);
    lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, name, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(SIG_CEN, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8); ch.writeUInt16LE(useDeflate ? 8 : 0, 10);
    ch.writeUInt16LE(dosTime, 12); ch.writeUInt16LE(dosDate, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += 30 + name.length + body.length;
  }
  const cen = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(SIG_EOCD, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cen.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cen, end]);
}

module.exports = { isZip, listEntries, readEntry, safeName, createZip, crc32 };
