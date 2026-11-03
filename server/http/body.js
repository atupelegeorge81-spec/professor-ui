'use strict';
const { HttpError } = require('../util/errors');

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const len = Number(req.headers['content-length'] || 0);
    if (len > limit) { req.resume(); return reject(new HttpError(413, 'too_large', 'That upload is too large.')); }
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new HttpError(413, 'too_large', 'That upload is too large.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseMultipart(buf, boundary) {
  const fields = {}; const files = [];
  const delim = Buffer.from('--' + boundary);
  let pos = buf.indexOf(delim);
  while (pos >= 0) {
    const start = pos + delim.length;
    if (buf.subarray(start, start + 2).toString() === '--') break;
    const next = buf.indexOf(delim, start);
    if (next < 0) break;
    let part = buf.subarray(start + 2, next - 2); // strip leading CRLF and trailing CRLF
    const he = part.indexOf('\r\n\r\n');
    if (he >= 0) {
      const head = part.subarray(0, he).toString('utf8'); const data = part.subarray(he + 4);
      const disp = /content-disposition:[^\r\n]*/i.exec(head)?.[0] || '';
      const name = /\bname="([^"]*)"/i.exec(disp)?.[1];
      const filename = /\bfilename="([^"]*)"/i.exec(disp)?.[1];
      const ctype = /content-type:\s*([^\r\n]+)/i.exec(head)?.[1]?.trim();
      if (name !== undefined) {
        if (filename !== undefined) { if (filename) files.push({ field: name, filename, contentType: ctype || 'application/octet-stream', data: Buffer.from(data) }); }
        else fields[name] = data.toString('utf8');
      }
    }
    pos = next;
  }
  return { fields, files };
}

/** Fills ctx.body (object) and ctx.files ([]) for POST/PUT/PATCH/DELETE. */
async function parseBody(ctx, limits) {
  const { req } = ctx;
  ctx.body = {}; ctx.files = []; ctx.rawBody = null;
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return;
  const type = (req.headers['content-type'] || '').toLowerCase();
  if (type.startsWith('multipart/form-data')) {
    const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(req.headers['content-type'])?.slice(1).find(Boolean);
    if (!boundary) throw new HttpError(400, 'bad_request', 'Missing multipart boundary.');
    const raw = await readRaw(req, limits.uploadBytes);
    const { fields, files } = parseMultipart(raw, boundary);
    ctx.body = fields; ctx.files = files; return;
  }
  const raw = await readRaw(req, limits.jsonBytes);
  ctx.rawBody = raw;
  if (!raw.length) return;
  if (type.includes('application/json')) {
    try { const v = JSON.parse(raw.toString('utf8')); ctx.body = v && typeof v === 'object' ? v : {}; } catch { throw new HttpError(400, 'bad_json', 'That request was not valid JSON.'); }
  } else if (type.includes('application/x-www-form-urlencoded')) {
    ctx.body = Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
  }
}
module.exports = { parseBody, parseMultipart, readRaw };
