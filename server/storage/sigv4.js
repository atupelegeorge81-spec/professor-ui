'use strict';
// AWS Signature Version 4 for S3-compatible APIs (AWS S3, Cloudflare R2, Supabase Storage, MinIO).
const crypto = require('node:crypto');

const h = (k, d, enc) => crypto.createHmac('sha256', k).update(d).digest(enc);
const sha256Hex = (d) => crypto.createHash('sha256').update(d).digest('hex');
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const encPath = (p) => p.split('/').map((seg) => enc(decodeURIComponent(seg))).join('/');

function amzDate(d = new Date()) { return d.toISOString().replace(/[:-]|\.\d{3}/g, ''); }

function signingKey(secret, date8, region, service) {
  return h(h(h(h('AWS4' + secret, date8), region), service), 'aws4_request');
}

function canonicalQuery(searchParams) {
  return [...searchParams.entries()].map(([k, v]) => [enc(k), enc(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('&');
}

/** Header-based auth. Returns the headers to send (including Authorization). */
function signRequest({ method, url, headers = {}, payloadHash, region, service = 's3', accessKeyId, secretAccessKey, date = new Date() }) {
  const u = new URL(url);
  const stamp = amzDate(date); const date8 = stamp.slice(0, 8);
  const hdrs = { ...headers, host: u.host, 'x-amz-date': stamp, 'x-amz-content-sha256': payloadHash };
  const names = Object.keys(hdrs).map((k) => k.toLowerCase()).sort();
  const lower = {}; Object.entries(hdrs).forEach(([k, v]) => { lower[k.toLowerCase()] = String(v).trim().replace(/\s+/g, ' '); });
  const canonical = [method.toUpperCase(), encPath(u.pathname), canonicalQuery(u.searchParams), names.map((n) => `${n}:${lower[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const scope = `${date8}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256Hex(canonical)].join('\n');
  const sig = h(signingKey(secretAccessKey, date8, region, service), toSign, 'hex');
  hdrs.Authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}`;
  return hdrs;
}

/** Query-string presigned URL (GET by default). */
function presign({ method = 'GET', url, expires = 60, region, service = 's3', accessKeyId, secretAccessKey, date = new Date(), extraQuery = {} }) {
  const u = new URL(url);
  const stamp = amzDate(date); const date8 = stamp.slice(0, 8);
  const scope = `${date8}/${region}/${service}/aws4_request`;
  u.searchParams.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
  u.searchParams.set('X-Amz-Credential', `${accessKeyId}/${scope}`);
  u.searchParams.set('X-Amz-Date', stamp);
  u.searchParams.set('X-Amz-Expires', String(expires));
  u.searchParams.set('X-Amz-SignedHeaders', 'host');
  for (const [k, v] of Object.entries(extraQuery)) u.searchParams.set(k, v);
  const canonical = [method, encPath(u.pathname), canonicalQuery(u.searchParams), `host:${u.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256Hex(canonical)].join('\n');
  const sig = h(signingKey(secretAccessKey, date8, region, service), toSign, 'hex');
  u.searchParams.set('X-Amz-Signature', sig);
  return u.toString();
}

module.exports = { signRequest, presign, sha256Hex, amzDate, enc, encPath, canonicalQuery, signingKey };
