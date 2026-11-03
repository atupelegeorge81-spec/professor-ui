'use strict';
// A tiny S3-compatible server for tests. It verifies AWS Signature V4 with its OWN implementation (not server/storage/sigv4.js),
// so a signing bug in the app cannot be hidden by sharing the same code. Supports path-style PUT/GET/HEAD/DELETE,
// header-signed requests and presigned GET URLs. Not a full S3: no listing, multipart or ACLs.
const http = require('node:http');
const crypto = require('node:crypto');

const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
const hex = (d) => crypto.createHash('sha256').update(d).digest('hex');
const rfc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const canonPath = (raw) => raw.split('/').map((seg) => rfc(decodeURIComponent(seg))).join('/');

function create({ bucket = 'test-bucket', accessKeyId = 'AKIATESTKEY', secretAccessKey = 'test-secret-key', region = 'auto', now = () => Date.now() } = {}) {
  const objects = new Map(); // key -> { data, type }
  const log = []; // { method, key, auth: 'header' | 'query' | 'none', ok }
  const stats = { rejected: 0, accepted: 0 };

  function expectedSig({ method, rawPath, query, headers, signedHeaders, payloadHash, amzDate, scope }) {
    const q = [...query.entries()].filter(([k]) => k !== 'X-Amz-Signature').map(([k, v]) => [rfc(k), rfc(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('&');
    const names = signedHeaders.split(';');
    const canonical = [method, canonPath(rawPath), q, names.map((n) => `${n}:${String(headers[n] ?? '').trim().replace(/\s+/g, ' ')}\n`).join(''), signedHeaders, payloadHash].join('\n');
    const [d8, reg, svc] = scope.split('/');
    const k = hmac(hmac(hmac(hmac('AWS4' + secretAccessKey, d8), reg), svc), 'aws4_request');
    return crypto.createHmac('sha256', k).update(['AWS4-HMAC-SHA256', amzDate, scope, hex(canonical)].join('\n')).digest('hex');
  }

  function authenticate(req, url, body) {
    const h = req.headers;
    const rawPath = url.pathname;
    if (url.searchParams.has('X-Amz-Signature')) {
      const q = url.searchParams;
      if (q.get('X-Amz-Algorithm') !== 'AWS4-HMAC-SHA256') return { ok: false, why: 'algorithm' };
      const [akid, ...scopeParts] = q.get('X-Amz-Credential').split('/'); const scope = scopeParts.join('/');
      if (akid !== accessKeyId) return { ok: false, why: 'unknown key' };
      const amzDate = q.get('X-Amz-Date');
      const t = Date.UTC(+amzDate.slice(0, 4), +amzDate.slice(4, 6) - 1, +amzDate.slice(6, 8), +amzDate.slice(9, 11), +amzDate.slice(11, 13), +amzDate.slice(13, 15));
      if (now() > t + Number(q.get('X-Amz-Expires')) * 1000) return { ok: false, why: 'expired' };
      if (req.method !== 'GET' && req.method !== 'HEAD') return { ok: false, why: 'presigned only for reads' };
      const sig = expectedSig({ method: req.method, rawPath, query: q, headers: h, signedHeaders: q.get('X-Amz-SignedHeaders'), payloadHash: 'UNSIGNED-PAYLOAD', amzDate, scope });
      return sig === q.get('X-Amz-Signature') ? { ok: true, mode: 'query' } : { ok: false, why: 'signature mismatch (query)' };
    }
    const auth = h.authorization || '';
    const m = /^AWS4-HMAC-SHA256 Credential=([^/]+)\/([^,]+), SignedHeaders=([^,]+), Signature=([0-9a-f]{64})$/.exec(auth);
    if (!m) return { ok: false, why: 'no auth' };
    const [, akid, scope, signedHeaders, signature] = m;
    if (akid !== accessKeyId) return { ok: false, why: 'unknown key' };
    const amzDate = h['x-amz-date'];
    const t = Date.UTC(+amzDate.slice(0, 4), +amzDate.slice(4, 6) - 1, +amzDate.slice(6, 8), +amzDate.slice(9, 11), +amzDate.slice(11, 13), +amzDate.slice(13, 15));
    if (Math.abs(now() - t) > 15 * 60 * 1000) return { ok: false, why: 'clock skew' };
    const payloadHash = h['x-amz-content-sha256'];
    if (payloadHash !== 'UNSIGNED-PAYLOAD' && payloadHash !== hex(body)) return { ok: false, why: 'payload hash does not match body' };
    if (!signedHeaders.split(';').includes('host') || !signedHeaders.split(';').includes('x-amz-date')) return { ok: false, why: 'host and x-amz-date must be signed' };
    const sig = expectedSig({ method: req.method, rawPath, query: url.searchParams, headers: h, signedHeaders, payloadHash, amzDate, scope });
    return sig === signature ? { ok: true, mode: 'header' } : { ok: false, why: 'signature mismatch (header)' };
  }

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = new URL(req.url, 'http://x');
      const parts = url.pathname.split('/').filter(Boolean);
      const bkt = decodeURIComponent(parts[0] || ''); const key = parts.slice(1).map(decodeURIComponent).join('/');
      const a = authenticate(req, url, body);
      const entry = { method: req.method, key, auth: a.ok ? a.mode : 'none', ok: a.ok, why: a.why };
      log.push(entry);
      const xml = (status, code, msg) => { res.writeHead(status, { 'Content-Type': 'application/xml' }); res.end(`<?xml version="1.0"?><Error><Code>${code}</Code><Message>${msg}</Message></Error>`); };
      if (!a.ok) { stats.rejected++; return xml(403, 'SignatureDoesNotMatch', a.why); }
      stats.accepted++;
      if (bkt !== bucket) return xml(404, 'NoSuchBucket', 'The specified bucket does not exist');
      if (req.method === 'PUT') { objects.set(key, { data: body, type: req.headers['content-type'] || 'application/octet-stream' }); res.writeHead(200, { ETag: `"${crypto.createHash('md5').update(body).digest('hex')}"` }); return res.end(); }
      const o = objects.get(key);
      if (req.method === 'DELETE') { objects.delete(key); res.writeHead(204); return res.end(); }
      if (!o) return req.method === 'HEAD' ? (res.writeHead(404), res.end()) : xml(404, 'NoSuchKey', 'The specified key does not exist.');
      const headers = { 'Content-Type': url.searchParams.get('response-content-type') || o.type, 'Content-Length': o.data.length };
      const cd = url.searchParams.get('response-content-disposition'); if (cd) headers['Content-Disposition'] = cd;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : o.data);
    });
  });

  return {
    bucket, accessKeyId, secretAccessKey, region, objects, log, stats,
    start() { return new Promise((r) => server.listen(0, '127.0.0.1', () => { this.endpoint = `http://127.0.0.1:${server.address().port}`; r(this); })); },
    stop() { return new Promise((r) => server.close(() => r())); },
    /** The storage options an app would put in .env to talk to this server. */
    env() { return { STORAGE_DRIVER: 's3', S3_BUCKET: bucket, S3_ENDPOINT: this.endpoint, S3_REGION: region, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey, S3_FORCE_PATH_STYLE: 'true' }; },
  };
}
module.exports = { create };
