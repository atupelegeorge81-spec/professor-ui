'use strict';
// Makes the card cover when the pack did not bring one: a poster picture plus a short looping, muted video of the demo.
// It happens ONCE, at upload time, in a separate Chromium + ffmpeg process (nothing runs when visitors browse).
// Chromium is driven over the DevTools protocol with Node's built-in WebSocket, so the app keeps zero npm dependencies.
// When Chromium/ffmpeg are not installed on the server the item is marked "needs a cover" and the admin is told exactly what to do.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { uuid, sha256 } = require('../util/crypto');

const SECONDS = 6; const W = 1280; const H = 800; const MAX_VIDEO = 1.2 * 1048576;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function which(names) {
  for (const n of names) {
    if (n.includes('/')) { try { fs.accessSync(n, fs.constants.X_OK); return n; } catch { continue; } }
    const r = spawnSync('which', [n], { encoding: 'utf8' }); if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}
function findChromium(env) {
  const cands = [env.CHROMIUM_PATH, 'chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome'].filter(Boolean);
  const hit = which(cands); if (hit) return hit;
  for (const root of [env.PLAYWRIGHT_BROWSERS_PATH, path.join(os.homedir(), '.cache', 'ms-playwright')].filter(Boolean)) {   // Playwright's download, when present
    try {
      for (const d of fs.readdirSync(root).filter((x) => /^chromium-\d+/.test(x)).sort().reverse()) {
        for (const sub of ['chrome-linux/chrome', 'chrome-linux64/chrome']) { const p = path.join(root, d, sub); if (fs.existsSync(p)) return p; }
      }
    } catch { /* not there */ }
  }
  return null;
}

function run(cmd, args, { timeout = 60000 } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }); let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    const t = setTimeout(() => p.kill('SIGKILL'), timeout);
    p.on('close', (code) => { clearTimeout(t); resolve({ code, err }); });
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, err: e.message }); });
  });
}

/** Tiny DevTools client (browser endpoint, flattened sessions). */
async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl); let n = 0; const waiting = new Map(); const handlers = new Map();
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('Could not talk to Chromium.')); });
  ws.onmessage = (m) => {
    let d; try { d = JSON.parse(m.data); } catch { return; }
    if (d.id && waiting.has(d.id)) { const w = waiting.get(d.id); waiting.delete(d.id); d.error ? w.rej(new Error(d.error.message)) : w.res(d.result); }
    else if (d.method && handlers.has(d.method)) handlers.get(d.method).forEach((f) => f(d.params));
  };
  return {
    send: (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++n; waiting.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }),
    on: (method, f) => { if (!handlers.has(method)) handlers.set(method, []); handlers.get(method).push(f); },
    close: () => { try { ws.close(); } catch { /* closed */ } },
  };
}

function create({ config, repos, storage }) {
  const env = process.env;
  const enabled = env.COVER_AUTO === '1' || (env.COVER_AUTO !== '0' && config.env !== 'test');
  let toolsCache = null;
  const tools = () => {
    if (toolsCache) return toolsCache;
    toolsCache = { chromium: findChromium(env), ffmpeg: which([env.FFMPEG_PATH, 'ffmpeg'].filter(Boolean)) };
    return toolsCache;
  };
  let chain = Promise.resolve(); const queued = new Set();

  async function recordDemo(url, dir, deadline) {
    const t = tools(); const profile = path.join(dir, 'profile'); fs.mkdirSync(profile, { recursive: true });
    const chrome = spawn(t.chromium, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--mute-audio', '--no-first-run',
      '--disable-extensions', '--disable-background-networking', `--window-size=${W},${H}`, '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let log = ''; const wsUrl = await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('Chromium did not start.')), 15000);
      chrome.stderr.on('data', (d) => { log = (log + d).slice(-1500); const m = /DevTools listening on (ws:\/\/\S+)/.exec(log); if (m) { clearTimeout(to); res(m[1]); } });
      chrome.on('error', (e) => { clearTimeout(to); rej(e); }); chrome.on('close', () => { clearTimeout(to); rej(new Error('Chromium closed early.')); });
    });
    const kill = setTimeout(() => chrome.kill('SIGKILL'), Math.max(5000, deadline - Date.now()));
    let c;
    try {
      c = await connect(wsUrl);
      const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p) => c.send(m, p, sessionId);
      await s('Page.enable'); await s('Runtime.enable');
      await s('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
      const loaded = new Promise((r) => { c.on('Page.loadEventFired', r); setTimeout(r, 15000); });
      await s('Page.navigate', { url }); await loaded; await sleep(1300);
      const poster = Buffer.from((await s('Page.captureScreenshot', { format: 'jpeg', quality: 82 })).data, 'base64');
      const frames = []; const fdir = path.join(dir, 'frames'); fs.mkdirSync(fdir, { recursive: true });
      c.on('Page.screencastFrame', (p) => {
        const name = `f${String(frames.length).padStart(5, '0')}.jpg`; fs.writeFileSync(path.join(fdir, name), Buffer.from(p.data, 'base64')); frames.push({ name, ts: p.metadata.timestamp });
        s('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
      });
      await s('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
      const T = SECONDS * 1000;
      await s('Runtime.evaluate', { expression: `(()=>{document.documentElement.style.scrollBehavior='auto';const max=Math.min(3200,Math.max(document.documentElement.scrollHeight,(document.body&&document.body.scrollHeight)||0)-innerHeight);if(max<120)return 0;const t0=performance.now();const ease=x=>x<.5?2*x*x:1-Math.pow(-2*x+2,2)/2;(function f(now){const p=Math.min(1,(now-t0)/${T});const q=p<.5?ease(p*2):ease((1-p)*2);scrollTo(0,max*q);if(p<1)requestAnimationFrame(f)})(t0);return max})()` });
      await sleep(T + 250);
      await s('Page.stopScreencast').catch(() => {});
      return { poster, frames, fdir };
    } finally { clearTimeout(kill); if (c) c.close(); chrome.kill('SIGKILL'); }
  }

  async function encode(frames, fdir, out, scaleW, crf) {
    const t0 = frames[0].ts; const end = t0 + SECONDS; const lines = [];
    frames.forEach((f, i) => { const next = i + 1 < frames.length ? frames[i + 1].ts : end; lines.push(`file '${f.name}'`, `duration ${Math.max(0.02, Math.min(next, end) - f.ts).toFixed(3)}`); });
    lines.push(`file '${frames[frames.length - 1].name}'`);
    const list = path.join(fdir, 'list.txt'); fs.writeFileSync(list, lines.join('\n'));
    return run(tools().ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', `fps=24,scale=${scaleW}:-2:flags=lanczos,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-movflags', '+faststart', '-an', '-t', String(SECONDS), out], { timeout: 60000 });
  }

  async function swapCover(asset, { poster, video, note }) {
    const dropKinds = async (kind) => { for (const r of await repos.assets.filesFor(asset.id, kind)) { try { await storage.delete(r.storage_key); } catch { /* best effort */ } } await repos.assets.deleteFileRows(asset.id, kind); };
    const patch = { cover_status: 'ready', cover_note: note || 'auto' };
    if (poster) { await dropKinds('cover'); const key = `public/covers/${asset.id}/${uuid()}.jpg`; await storage.put(key, poster, { contentType: 'image/jpeg' });
      await repos.assets.addFile({ assetId: asset.id, kind: 'cover', storageKey: key, filename: path.basename(key), size: poster.length, mime: 'image/jpeg', sha256: sha256(poster) }); patch.cover_key = key; }
    if (video) { await dropKinds('cover_video'); const key = `public/covers/${asset.id}/${uuid()}.mp4`; await storage.put(key, video, { contentType: 'video/mp4' });
      await repos.assets.addFile({ assetId: asset.id, kind: 'cover_video', storageKey: key, filename: path.basename(key), size: video.length, mime: 'video/mp4', sha256: sha256(video) }); patch.cover_video_key = key; }
    await repos.assets.update(asset.id, patch);
  }

  const fail = (id, note) => repos.assets.update(id, { cover_status: 'failed', cover_note: String(note).slice(0, 300) }).catch(() => {});

  async function job(id, origin) {
    const asset = await repos.assets.byId(id); if (!asset) return;
    if (!asset.previewEntry) return fail(id, 'There is no demo to record. Put a cover.png or cover.mp4 in the pack, or upload a cover.');
    const t = tools();
    if (!t.chromium) return fail(id, 'This server has no Chromium to record the demo. Put cover.png or cover.mp4 in the pack (or upload a cover), or install Chromium and ffmpeg on the server.');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pui-cover-')); const deadline = Date.now() + 75000;
    try {
      const rec = await recordDemo(`${origin}/p/${asset.id}/${asset.previewEntry}`, dir, deadline);
      let poster = rec.poster; let video = null; let note = 'auto';
      if (t.ffmpeg && rec.frames.length) {
        const pj = path.join(dir, 'poster.jpg'); fs.writeFileSync(path.join(dir, 'poster-raw.jpg'), rec.poster);
        const pr = await run(t.ffmpeg, ['-y', '-loglevel', 'error', '-i', path.join(dir, 'poster-raw.jpg'), '-vf', 'scale=800:-2', '-q:v', '4', pj]); if (pr.code === 0) poster = fs.readFileSync(pj);
        const out = path.join(dir, 'cover.mp4'); let r = await encode(rec.frames, rec.fdir, out, 640, 30);
        if (r.code === 0 && fs.statSync(out).size > MAX_VIDEO) r = await encode(rec.frames, rec.fdir, out, 480, 36);
        if (r.code === 0 && fs.existsSync(out) && fs.statSync(out).size <= 3 * 1048576) video = fs.readFileSync(out);
        else note = `auto (picture only: the video step failed: ${(r.err || 'too large').trim().slice(0, 120)})`;
      } else if (!t.ffmpeg) note = 'auto (picture only: ffmpeg is not installed on this server)';
      if (!(await repos.assets.byId(id))) return;
      await swapCover(asset, { poster, video, note });
    } catch (e) { await fail(id, `The cover could not be made: ${e.message}`); }
    finally { fs.rm(dir, { recursive: true, force: true }, () => {}); }
  }

  async function posterFromVideo(asset) {
    const t = tools(); if (!t.ffmpeg || !asset.coverVideoKey) return;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pui-poster-'));
    try {
      const vin = path.join(dir, 'in.mp4'); fs.writeFileSync(vin, await storage.get(asset.coverVideoKey)); const pj = path.join(dir, 'p.jpg');
      const r = await run(t.ffmpeg, ['-y', '-loglevel', 'error', '-i', vin, '-ss', '0.4', '-frames:v', '1', '-vf', 'scale=800:-2', '-q:v', '4', pj]);
      if (r.code === 0 && fs.existsSync(pj)) { const cur = await repos.assets.byId(asset.id); if (cur) await swapCover(cur, { poster: fs.readFileSync(pj), video: null, note: cur.coverNote || 'pack' }); }
    } catch { /* the video still plays without a poster */ } finally { fs.rm(dir, { recursive: true, force: true }, () => {}); }
  }

  return {
    tools, enabled,
    /** Call after an upload. Returns once the state is saved; the slow part continues in the background. */
    async afterSave(asset, origin) {
      if (!asset) return asset;
      if (asset.coverStatus === 'pending') {
        if (!enabled) { await fail(asset.id, 'Automatic covers are switched off on this server (COVER_AUTO=0). Put cover.png or cover.mp4 in the pack, or upload a cover.'); return repos.assets.byId(asset.id); }
        if (!tools().chromium) { await job(asset.id, origin); return repos.assets.byId(asset.id); }
        if (!queued.has(asset.id)) { queued.add(asset.id); chain = chain.then(() => job(asset.id, origin)).catch(() => {}).finally(() => queued.delete(asset.id)); }
      } else if (asset.coverVideoKey && !asset.coverKey && enabled) { chain = chain.then(() => posterFromVideo(asset)).catch(() => {}); }
      return asset;
    },
    /** Admin pressed "Make the cover again". */
    async regenerate(id, origin) {
      const a = await repos.assets.byId(id); if (!a) return null;
      await repos.assets.update(id, { cover_status: 'pending', cover_note: '' });
      return this.afterSave(await repos.assets.byId(id), origin);
    },
  };
}
module.exports = { create };
