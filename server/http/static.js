'use strict';
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.map': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm', '.zip': 'application/zip', '.xml': 'application/xml',
};
const mimeOf = (name) => MIME[path.extname(name).toLowerCase()] || 'application/octet-stream';

async function serveFile(ctx, root, rel, { cache = false } = {}) {
  const full = path.resolve(root, '.' + path.sep + rel);
  if (!full.startsWith(path.resolve(root) + path.sep)) return false;
  let st; try { st = await fs.promises.stat(full); } catch { return false; }
  if (!st.isFile()) return false;
  const { res } = ctx;
  res.writeHead(200, { 'Content-Type': mimeOf(full), 'Content-Length': st.size, 'Cache-Control': cache ? 'public, max-age=3600' : 'no-cache', 'X-Content-Type-Options': 'nosniff', ...ctx.extraHeaders });
  if (ctx.req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(full).pipe(res);
  return true;
}
module.exports = { serveFile, mimeOf, MIME };
