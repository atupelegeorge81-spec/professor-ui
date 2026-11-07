'use strict';
// Pack scanner. One ZIP goes in; this finds what is what by ROLE (not by fixed file names) and splits it:
//   demo     -> the folder with the page that runs in the sandboxed preview (never part of the customer download when it
//               sits in a folder that is clearly only a demo: demo/, preview/, live/, showcase/ ...)
//   code     -> everything the customer gets (a fresh ZIP built from the pack, without demo-only files, junk and the cover)
//   license  -> LICENSE / LICENCE / COPYING
//   cover    -> cover.* / showcase.* / poster.* / thumbnail.* (png, jpg, webp, mp4, webm) at the top of the pack or demo
// A pack.json at the top of the pack can override anything (demo, cover, license, exclude, title, summary, tags ...).
const path = require('node:path');
const zip = require('./../util/zip');

const DEMO_DIRS = new Set(['demo', 'demos', 'preview', 'previews', 'live', 'live-preview', 'livepreview', 'showcase', '_demo', '_preview']);
const BUILD_DIRS = ['dist', 'build', 'public', 'docs', 'www', 'site', 'out', 'web', 'app'];
const JUNK = [/(^|\/)node_modules\//, /(^|\/)\.git\//, /(^|\/)\.DS_Store$/, /(^|\/)Thumbs\.db$/i, /(^|\/)__MACOSX\//, /\.pyc$/];
const COVER_NAME = /^(cover|showcase|poster|thumbnail|thumb)\.(mp4|webm|webp|png|jpe?g)$/i;
const DEMO_EXT = new Set(['.html', '.htm', '.css', '.js', '.mjs', '.json', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.woff2', '.woff', '.ttf', '.txt', '.ico', '.map', '.mp4', '.webm']);
const LIMIT = { files: 3000, unpacked: 250 * 1048576, demoFiles: 1500, demoBytes: 24 * 1048576, demoEach: 8 * 1048576, coverVideo: 4 * 1048576, coverImage: 3 * 1048576 };

const ext = (n) => path.extname(n).toLowerCase();
const base = (n) => n.split('/').pop();
const depth = (n) => n.split('/').length - 1;
const bad = (msg) => { const e = new Error(msg); e.packError = true; return e; };

function clean(name) {
  const n = zip.safeName(name);
  return n;
}

/** Read-only analysis. Never writes anything. Returns a report plus the internal plan used by build(). */
function scan(buf, { filename = 'pack.zip' } = {}) {
  const errors = []; const warnings = [];
  if (!zip.isZip(buf)) throw bad('That file is not a valid ZIP.');
  let entries; try { entries = zip.listEntries(buf); } catch (e) { throw bad(e.message); }
  let items = [];
  for (const e of entries) {
    if (e.isDir) continue;
    if (e.encrypted) throw bad('Encrypted ZIPs are not supported.');
    const n = clean(e.name);
    if (n === null) throw bad(`The ZIP contains an unsafe path: ${e.name}`);
    if (n === 'skip') continue;
    items.push({ name: n, e });
  }
  if (!items.length) throw bad('The ZIP is empty.');
  if (items.length > 60000) throw bad('The ZIP has far too many files. Leave out node_modules and build caches.');

  // One wrapper folder around everything (the usual "zip the folder" result) is peeled off.
  let root = '';
  const tops = new Set(items.map((i) => i.name.split('/')[0]));
  if (tops.size === 1 && items.every((i) => i.name.includes('/'))) { root = `${[...tops][0]}/`; items = items.map((i) => ({ ...i, name: i.name.slice(root.length) })); }
  const rel = (n) => n;
  const byName = new Map(items.map((i) => [i.name, i]));

  // Optional manifest.
  let manifest = null;
  const mf = byName.get('pack.json');
  if (mf) { try { manifest = JSON.parse(zip.readEntry(buf, mf.e, 256 * 1024).toString('utf8')); if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw 0; } catch { warnings.push('pack.json could not be read (it must be a JSON object). It was ignored.'); manifest = null; } }
  const mpath = (v) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\\/g, '/').replace(/^\.?\//, '') : '');

  const live = items.filter((i) => !JUNK.some((r) => r.test(i.name)) && i.name !== 'pack.json');
  const junkCount = items.length - live.length - (mf ? 1 : 0);
  if (live.length > LIMIT.files) throw bad(`The ZIP has too many files (${LIMIT.files} max, not counting node_modules and .git).`);
  if (live.reduce((n, i) => n + i.e.size, 0) > LIMIT.unpacked) throw bad(`The ZIP is too large once unpacked (${LIMIT.unpacked / 1048576} MB max).`);

  // ---- demo ----
  let demo = null;
  const demoCandidates = (dir) => live.filter((i) => i.name.startsWith(dir) && /\.html?$/i.test(i.name));
  const entryIn = (dir) => {
    const inside = live.filter((i) => i.name.startsWith(dir));
    const idx = inside.filter((i) => base(i.name).toLowerCase() === 'index.html').sort((a, b) => depth(a.name) - depth(b.name))[0];
    if (idx) return idx.name.slice(dir.length);
    const any = inside.filter((i) => /\.html?$/i.test(i.name)).sort((a, b) => depth(a.name) - depth(b.name))[0];
    return any ? any.name.slice(dir.length) : null;
  };
  const mDemo = mpath(manifest && manifest.demo);
  if (mDemo) {
    const asFile = live.find((i) => i.name === mDemo && /\.html?$/i.test(i.name));
    if (asFile) { const dir = asFile.name.includes('/') ? asFile.name.slice(0, asFile.name.lastIndexOf('/') + 1) : ''; demo = { dir, entry: asFile.name.slice(dir.length), how: 'pack.json', exclude: DEMO_DIRS.has(dir.replace(/\/$/, '').split('/').pop().toLowerCase()) }; }
    else { const dir = mDemo.endsWith('/') ? mDemo : `${mDemo}/`; const entry = entryIn(dir); if (entry) demo = { dir, entry, how: 'pack.json', exclude: true }; else warnings.push(`pack.json says the demo is "${mDemo}" but no HTML page was found there. Looking for it automatically instead.`); }
  }
  if (!demo) {
    const dirs = [...new Set(live.map((i) => i.name.split('/').slice(0, -1)).filter((p) => p.length).flatMap((p) => p.map((_, k) => p.slice(0, k + 1).join('/') + '/')))];
    const explicit = dirs.filter((d) => DEMO_DIRS.has(d.replace(/\/$/, '').split('/').pop().toLowerCase()) && depth(d.slice(0, -1)) <= 2 && entryIn(d)).sort((a, b) => a.length - b.length)[0];
    if (explicit) demo = { dir: explicit, entry: entryIn(explicit), how: 'demo folder', exclude: true };
    else {
      const built = BUILD_DIRS.map((d) => `${d}/`).find((d) => live.some((i) => i.name === `${d}index.html`));
      if (live.some((i) => i.name === 'index.html')) demo = { dir: '', entry: 'index.html', how: 'index.html at the top (the project is the demo)', exclude: false };
      else if (built) demo = { dir: built, entry: 'index.html', how: `${built}index.html (built site)`, exclude: false };
      else { const any = live.filter((i) => base(i.name).toLowerCase() === 'index.html').sort((a, b) => depth(a.name) - depth(b.name))[0]; if (any && depth(any.name) <= 3) { const dir = any.name.slice(0, any.name.length - 'index.html'.length); demo = { dir, entry: 'index.html', how: `${any.name}`, exclude: false }; } }
    }
  }
  let demoFiles = [];
  if (demo) {
    const inDir = live.filter((i) => i.name.startsWith(demo.dir));
    let total = 0; let skipped = 0; let big = 0;
    for (const i of inDir) {
      const r = i.name.slice(demo.dir.length); if (!r) continue;
      if (demo.dir === '' && (/^(package(-lock)?\.json|tsconfig.*\.json|vite\.config|webpack\.config)/i.test(r))) { skipped++; continue; }
      if (!DEMO_EXT.has(ext(r))) { skipped++; continue; }
      if (i.e.size > LIMIT.demoEach) { big++; continue; }
      total += i.e.size; demoFiles.push({ name: r, path: i.name, e: i.e });
    }
    if (skipped) warnings.push(`${skipped} file${skipped === 1 ? '' : 's'} in the demo are of a type the preview does not serve (source files, fonts or data) and were left out of the preview.`);
    if (big) warnings.push(`${big} demo file${big === 1 ? ' is' : 's are'} over ${LIMIT.demoEach / 1048576} MB and were left out of the preview.`);
    if (total > LIMIT.demoBytes || demoFiles.length > LIMIT.demoFiles) { errors.push(`The demo is too big (limit ${LIMIT.demoBytes / 1048576} MB / ${LIMIT.demoFiles} files). Keep large videos and models out of the demo.`); demoFiles = []; }
    else if (!demoFiles.some((f) => f.name === demo.entry)) { errors.push(`The demo page ${demo.dir}${demo.entry} could not be read.`); demoFiles = []; }
    else {
      const html = zip.readEntry(buf, demoFiles.find((f) => f.name === demo.entry).e, 3 * 1048576).toString('utf8');
      if (!/<(html|body|div|script|style|svg|canvas|main|section)/i.test(html.slice(0, 6000))) warnings.push('The demo page does not look like a normal HTML page.');
      if (demo.dir && /(?:src|href)\s*=\s*["']\.\.\//i.test(html)) warnings.push('The demo page links to files outside its own folder (../). Those will be missing in the preview. Put the demo files together in one folder.');
      if (/(?:src|href)\s*=\s*["']\/(?!\/)[^"']/i.test(html)) warnings.push('The demo page uses absolute links (/file). Use relative links so the preview can find them.');
    }
  }

  // ---- cover ----
  let cover = null;
  const mCover = mpath(manifest && manifest.cover);
  const coverOf = (i, how) => ({ path: i.name, kind: /\.(mp4|webm)$/i.test(i.name) ? 'video' : 'image', ext: ext(i.name), size: i.e.size, how, e: i.e });
  if (mCover) { const i = live.find((x) => x.name === mCover && COVER_NAME.test(base(x.name)) || x.name === mCover && /\.(mp4|webm|webp|png|jpe?g)$/i.test(x.name)); if (i) cover = coverOf(i, 'pack.json'); else warnings.push(`pack.json says the cover is "${mCover}" but that file was not found.`); }
  if (!cover) {
    const top = live.filter((i) => !i.name.includes('/') && COVER_NAME.test(i.name));
    const inDemo = demo && demo.exclude ? live.filter((i) => i.name.startsWith(demo.dir) && !i.name.slice(demo.dir.length).includes('/') && COVER_NAME.test(base(i.name))) : [];
    const pool = [...top, ...inDemo];
    const pick = pool.find((i) => /\.(mp4|webm)$/i.test(i.name)) || pool[0];
    if (pick) cover = coverOf(pick, 'file name');
  }
  if (cover) {
    const lim = cover.kind === 'video' ? LIMIT.coverVideo : LIMIT.coverImage;
    if (cover.size > lim) { errors.push(`The cover ${cover.path} is ${(cover.size / 1048576).toFixed(1)} MB; the limit is ${lim / 1048576} MB. Use a shorter, smaller video.`); cover = null; }
  }

  // ---- license ----
  const lic = live.filter((i) => /^(license|licence|copying)(\.(md|txt))?$/i.test(base(i.name))).sort((a, b) => depth(a.name) - depth(b.name))[0] || null;
  if (!lic) warnings.push('No LICENSE file found in the pack. The store license you pick for the item still applies.');

  // ---- what the customer gets ----
  const manExclude = Array.isArray(manifest && manifest.exclude) ? manifest.exclude.map(mpath).filter(Boolean) : [];
  const dropped = { demo: 0, cover: 0, manifest: 0 };
  const codeItems = live.filter((i) => {
    if (demo && demo.exclude && i.name.startsWith(demo.dir)) { dropped.demo++; return false; }
    if (cover && i.name === cover.path) { dropped.cover++; return false; }
    if (manExclude.some((x) => i.name === x || i.name.startsWith(x.endsWith('/') ? x : `${x}/`))) { dropped.manifest++; return false; }
    return true;
  });
  if (!codeItems.length) errors.push('Nothing is left for the customer download after the demo and cover were set aside. Put the project code in the pack too.');
  if (demo && !demo.exclude && demo.dir === '' && codeItems.length === 1) warnings.push('The pack is just a demo page. The customer will download that page as the code.');
  if (!demo) {
    if (cover) warnings.push('No demo page (index.html) was found. The item will show its cover only, with no live preview.');
    else errors.push('No demo page was found. The pack needs an index.html, or a demo/ folder, or a pack.json that says where the demo is.');
  }

  // ---- details guessed from the pack ----
  const meta = guess({ buf, live, manifest, filename, demoText: demoFiles.length ? zip.readEntry(buf, demoFiles.find((f) => f.name === demo.entry).e, 3 * 1048576).toString('utf8') : '' });

  const report = {
    ok: !errors.length, errors, warnings,
    demo: demo ? { found: demoFiles.length > 0, dir: demo.dir, entry: demo.entry, how: demo.how, files: demoFiles.length, bytes: demoFiles.reduce((s, f) => s + f.e.size, 0), partOfDownload: !demo.exclude } : { found: false },
    code: { files: codeItems.length, bytes: codeItems.reduce((s, i) => s + i.e.size, 0), top: topLevel(codeItems.map((i) => i.name)) },
    license: lic ? { found: true, path: lic.name } : { found: false },
    cover: cover ? { found: true, kind: cover.kind, path: cover.path, how: cover.how, bytes: cover.size } : { found: false, willGenerate: !!demoFiles.length },
    set_aside: dropped, junk: junkCount, manifest: !!manifest, root,
    meta,
    fileList: codeItems.map((i) => i.name).sort().slice(0, 400),
  };
  return { report, plan: { buf, root, demo, demoFiles, cover, codeItems, lic, meta, errors } };
}

function topLevel(names) {
  const m = new Map();
  for (const n of names) { const t = n.includes('/') ? `${n.split('/')[0]}/` : n; m.set(t, (m.get(t) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, files]) => ({ name, files }));
}

function guess({ buf, live, manifest, filename, demoText }) {
  const out = { title: '', summary: '', description: '', tags: [], techStack: [], category: '' };
  const read = (name) => { const i = live.find((x) => x.name === name); try { return i ? zip.readEntry(buf, i.e, 512 * 1024).toString('utf8') : ''; } catch { return ''; } };
  let pkg = null; try { pkg = JSON.parse(read('package.json')); } catch { /* no package.json */ }
  const readme = read('README.md') || read('readme.md') || read('Readme.md');
  const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const arr = (v, n, l) => (Array.isArray(v) ? [...new Set(v.map((x) => str(String(x), l)).filter(Boolean))].slice(0, n) : []);
  const m = manifest || {};
  out.title = str(m.title, 80);
  if (!out.title && readme) { const h = /^#\s+(.+)$/m.exec(readme); if (h) out.title = h[1].replace(/[`*_]/g, '').trim().slice(0, 80); }
  if (!out.title && demoText) { const t = /<title>([^<]{3,80})<\/title>/i.exec(demoText); if (t) out.title = t[1].trim(); }
  if (!out.title && pkg && typeof pkg.name === 'string') out.title = pkg.name.replace(/^@[^/]+\//, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 80);
  if (!out.title) out.title = path.basename(filename, path.extname(filename)).replace(/[-_.]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 80);
  out.summary = str(m.summary, 160) || str(pkg && pkg.description, 160);
  if (!out.summary && readme) { const p = readme.split(/\n\s*\n/).map((x) => x.replace(/^#.*$/gm, '').replace(/[`*_>\[\]]/g, '').trim()).find((x) => x.length > 20); if (p) out.summary = p.replace(/\s+/g, ' ').slice(0, 160); }
  out.description = str(m.description, 5000) || (readme ? readme.slice(0, 1800).trim() : '');
  out.tags = arr(m.tags, 8, 24).length ? arr(m.tags, 8, 24) : arr(pkg && pkg.keywords, 8, 24);
  const deps = Object.keys({ ...(pkg && pkg.dependencies), ...(pkg && pkg.devDependencies) }).join(' ').toLowerCase();
  const exts = new Set(live.map((i) => ext(i.name)));
  const stack = [];
  if (exts.has('.html') || exts.has('.htm')) stack.push('HTML');
  if (exts.has('.css') || exts.has('.scss')) stack.push('CSS');
  if (exts.has('.ts') || exts.has('.tsx')) stack.push('TypeScript'); else if (exts.has('.js') || exts.has('.mjs')) stack.push('JavaScript');
  if (/\breact\b/.test(deps) || exts.has('.jsx') || exts.has('.tsx')) stack.push('React');
  if (/\bvue\b/.test(deps) || exts.has('.vue')) stack.push('Vue');
  if (/svelte/.test(deps) || exts.has('.svelte')) stack.push('Svelte');
  if (/tailwind/.test(deps)) stack.push('Tailwind');
  if (/\bthree\b/.test(deps) || /three(\.min)?\.js/i.test(demoText)) stack.push('Three.js');
  if (/\bgsap\b/.test(deps) || /gsap/i.test(demoText)) stack.push('GSAP');
  out.techStack = arr(m.techStack, 8, 24).length ? arr(m.techStack, 8, 24) : stack.slice(0, 8);
  const hay = `${out.title} ${out.summary} ${out.tags.join(' ')}`.toLowerCase();
  out.category = ['portfolios', 'websites', 'dashboards', 'ui-components', 'buttons-animations'].includes(m.category) ? m.category
    : /portfolio|resume|cv\b/.test(hay) ? 'portfolios' : /dashboard|admin panel|analytics/.test(hay) ? 'dashboards' : /button|animation|loader|hover|effect/.test(hay) ? 'buttons-animations'
    : /component|ui kit|card|navbar|modal|form/.test(hay) ? 'ui-components' : 'websites';
  return out;
}

/** Builds what gets stored. Throws a friendly error when the plan has blocking problems. */
function build(plan) {
  if (plan.errors.length) throw bad(plan.errors[0]);
  const { buf } = plan;
  const files = plan.codeItems.map((i) => ({ name: i.name, data: zip.readEntry(buf, i.e, 60 * 1048576) }));
  const code = zip.createZip(files);
  const preview = plan.demoFiles.length ? { kind: 'bundle', entry: plan.demo.entry, files: plan.demoFiles.map((f) => ({ name: f.name, data: zip.readEntry(buf, f.e, LIMIT.demoEach) })) } : null;
  const cover = plan.cover ? { kind: plan.cover.kind, ext: plan.cover.ext, data: zip.readEntry(buf, plan.cover.e, 5 * 1048576) } : null;
  return { code, preview, cover, count: files.length };
}

module.exports = { scan, build, LIMIT, DEMO_EXT, bad };
