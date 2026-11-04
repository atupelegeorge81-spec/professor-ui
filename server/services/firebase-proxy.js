'use strict';
// Same-origin proxy for Firebase's sign-in helper pages (/__/auth/handler, /__/auth/iframe, /__/firebase/init.json).
//
// Why: Google sign-in with signInWithPopup()/Redirect talks to a hidden iframe and a handler page on `authDomain`. When authDomain is
// <project>.firebaseapp.com but the website lives on another domain, modern browsers (Chrome on Android, Safari, Firefox) partition or
// block the storage those two pages share, so the popup closes without handing the result back and Firebase reports
// "auth/popup-closed-by-user" (shown as "Google sign-in was cancelled"). Serving those pages from the website's own domain fixes it.
// Firebase documents this as the supported fix: set authDomain to the website's host and forward /__/auth/** to <project>.firebaseapp.com.
//
// Only three fixed path prefixes are forwarded, to one fixed upstream host, with a short whitelist of request headers. No cookies are sent.
const http = require('node:http');
const https = require('node:https');

const PREFIX = /^\/__\/(auth|firebase)\//;
const PASS_REQUEST = ['accept', 'accept-language', 'content-type', 'content-length', 'user-agent', 'origin', 'referer'];
const DROP_RESPONSE = new Set(['connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'proxy-authenticate', 'proxy-authorization', 'set-cookie']);

function create({ config }) {
  const f = config.firebase;
  const active = !!(f.enabled && f.proxyAuth);
  const target = active ? new URL(f.upstream) : null;
  const lib = target && target.protocol === 'http:' ? http : https;
  return {
    active,
    matches: (pathname) => active && PREFIX.test(pathname),
    handle(req, res, url) {
      if (!['GET', 'HEAD', 'POST'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD, POST' }); return res.end(); }
      const headers = { host: target.host };
      for (const name of PASS_REQUEST) if (req.headers[name]) headers[name] = req.headers[name];
      if (headers.origin) headers.origin = target.origin;                       // upstream sees its own origin
      if (headers.referer) headers.referer = target.origin + '/';
      const up = lib.request({ protocol: target.protocol, hostname: target.hostname, port: target.port || undefined, method: req.method, path: url.pathname + url.search, headers, timeout: 10000 }, (r) => {
        const out = {};
        for (const [k, v] of Object.entries(r.headers)) if (!DROP_RESPONSE.has(k)) out[k] = v;
        res.writeHead(r.statusCode || 502, out);                                  // upstream headers on purpose: no CSP / COOP / X-Frame-Options of ours here
        r.pipe(res);
      });
      up.on('timeout', () => up.destroy(new Error('upstream timeout')));
      up.on('error', () => { if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' }); } res.end('Sign-in helper is not reachable. Try again.'); });
      req.pipe(up);
    },
  };
}
module.exports = { create };
