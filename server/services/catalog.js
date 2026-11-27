'use strict';
const pack = require('./pack');
const path = require('node:path');
const zip = require('../util/zip');
const { uuid, sha256 } = require('../util/crypto');
const { bad, conflict, notFound } = require('../util/errors');
const { mimeOf } = require('../http/static');

const CATEGORIES = [
  { id: 'portfolios', label: 'Portfolios', blurb: 'Personal sites that show your work.' },
  { id: 'websites', label: 'Websites', blurb: 'Landing pages and full sites.' },
  { id: 'dashboards', label: 'Dashboards', blurb: 'Admin panels, charts and data screens.' },
  { id: 'ui-components', label: 'UI components', blurb: 'Cards, forms and navigation components.' },
  { id: 'buttons-animations', label: 'Buttons and animations', blurb: 'Buttons, hover effects and CSS animations.' },
];
const LICENSES = [
  { id: 'standard', label: 'Standard', blurb: 'Use in personal and client projects. No reselling the source.' },
  { id: 'extended', label: 'Extended', blurb: 'Use in products you sell. No reselling the source on its own.' },
  { id: 'open', label: 'Open (MIT)', blurb: 'Use, change and share freely with the licence text kept.' },
];
const ACCENTS = ['violet', 'blue', 'teal', 'lime', 'amber'];
const PREVIEW_EXT = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff2', '.woff', '.ttf', '.txt', '.ico', '.map']);
const MAX_PRICE = 100000000;

const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const truthy = (v) => v === true || /^(1|true|on|yes)$/i.test(String(v));
const list = (v, max, len) => {
  let a = v;
  if (typeof v === 'string') { try { a = JSON.parse(v); } catch { a = v.split(','); } }
  if (!Array.isArray(a)) a = [];
  return [...new Set(a.map((x) => String(x).trim()).filter(Boolean).map((x) => x.slice(0, len)))].slice(0, max);
};

function create({ config, repos, storage }) {
  const urls = {
    cover: (a) => (a.coverKey ? `/m/${a.id}/${a.coverKey.split('/').pop()}` : null),
    coverVideo: (a) => (a.coverVideoKey ? `/m/${a.id}/${a.coverVideoKey.split('/').pop()}` : null),
    preview: (a) => (a.previewEntry ? `/p/${a.id}/${a.previewEntry}` : null),
  };

  function present(a, { admin = false } = {}) {
    const o = {
      id: a.id, slug: a.slug, title: a.title, summary: a.summary, description: a.description, category: a.category, tags: a.tags, techStack: a.techStack,
      license: a.license, isFree: a.isFree,
      // Prices stay in the database (the code is kept, not deleted) but they are
      // not published while paid items are switched off. Read them again by
      // setting PAID_ENABLED=1.
      price: config.payment.enabled ? a.price : 0,
      accent: a.accent, featured: a.featured, coverUrl: urls.cover(a), coverVideoUrl: urls.coverVideo(a), previewUrl: urls.preview(a),
      owners: a.owners, downloads: a.downloads, ratingAvg: a.ratingAvg, ratingCount: a.ratingCount, publishedAt: a.publishedAt, createdAt: a.createdAt,
    };
    if (admin) Object.assign(o, { coverStatus: a.coverStatus, coverNote: a.coverNote, status: a.status, views: a.views, downloads: a.downloads, isDemo: a.isDemo, updatedAt: a.updatedAt });
    return o;
  }

  function parseFields(b, existing = null) {
    const out = {};
    const has = (k) => b[k] !== undefined;
    if (!existing || has('title')) {
      const t = String(b.title || '').trim();
      if (t.length < 3 || t.length > 80) throw bad('invalid_title', 'The title needs 3 to 80 characters.');
      out.title = t;
    }
    if (!existing || has('slug')) {
      const s = slugify(b.slug || b.title || (existing && existing.title) || '');
      if (!s || s.length < 3) throw bad('invalid_slug', 'The slug needs at least 3 letters or numbers.');
      out.slug = s;
    }
    if (!existing || has('category')) {
      if (!CATEGORIES.some((c) => c.id === b.category)) throw bad('invalid_category', 'Pick a category.');
      out.category = b.category;
    }
    if (has('summary')) { const s = String(b.summary).trim(); if (s.length > 160) throw bad('invalid_summary', 'The short summary can be 160 characters at most.'); out.summary = s; }
    if (has('description')) { const s = String(b.description).trim(); if (s.length > 5000) throw bad('invalid_description', 'The description can be 5000 characters at most.'); out.description = s; }
    if (has('tags')) out.tags = list(b.tags, 8, 24);
    if (has('techStack')) out.tech_stack = list(b.techStack, 8, 24);
    if (has('license')) { if (!LICENSES.some((l) => l.id === b.license)) throw bad('invalid_license', 'Pick a licence.'); out.license = b.license; }
    if (has('accent')) { if (!ACCENTS.includes(b.accent)) throw bad('invalid_accent', 'Pick a card colour.'); out.accent = b.accent; }
    if (has('featured')) out.featured = truthy(b.featured);
    if (has('status')) { if (!['draft', 'published'].includes(b.status)) throw bad('invalid_status', 'Status must be draft or published.'); out.status = b.status; }
    const isFree = has('isFree') ? truthy(b.isFree) : existing ? existing.isFree : false;
    if (has('isFree')) out.is_free = isFree;
    if (isFree) out.price = 0;
    else if (has('price') || (existing && has('isFree'))) {
      const price = Math.round(Number(has('price') ? b.price : existing.price));
      if (!Number.isFinite(price) || price < 1 || price > MAX_PRICE) throw bad('invalid_price', 'A paid item needs a price above 0.');
      out.price = price;
    } else if (!existing) throw bad('invalid_price', 'A paid item needs a price above 0.');
    return out;
  }

  // ---- file validation ----
  const isPng = (b) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47;
  const isJpg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const isWebp = (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';

  function checkCode(file) {
    if (!/\.zip$/i.test(file.filename)) throw bad('invalid_code_file', 'The code file must be a .zip.');
    if (file.data.length > config.limits.codeZipBytes) throw bad('code_too_large', `The code zip is too large (limit ${Math.round(config.limits.codeZipBytes / 1048576)} MB).`);
    if (!zip.isZip(file.data)) throw bad('invalid_code_file', 'That file is not a valid ZIP.');
    let entries;
    try { entries = zip.listEntries(file.data); } catch (e) { throw bad('invalid_code_file', e.message); }
    const files = entries.filter((e) => !e.isDir);
    if (!files.length) throw bad('invalid_code_file', 'The ZIP is empty.');
    if (files.length > 3000) throw bad('invalid_code_file', 'The ZIP has too many files (3000 max).');
    if (files.reduce((n, e) => n + e.size, 0) > 300 * 1048576) throw bad('invalid_code_file', 'The ZIP is too large once unpacked.');
    for (const e of files) { if (zip.safeName(e.name) === null) throw bad('invalid_code_file', `The ZIP contains an unsafe path: ${e.name}`); if (e.encrypted) throw bad('invalid_code_file', 'Encrypted ZIPs are not supported.'); }
    return { count: files.length };
  }
  const isMp4 = (b) => b.length > 12 && b.toString('ascii', 4, 8) === 'ftyp';
  const isWebm = (b) => b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3;
  function checkCover(file) {
    const video = isMp4(file.data) ? '.mp4' : isWebm(file.data) ? '.webm' : null;
    if (video) {
      if (file.data.length > 4 * 1048576) throw bad('cover_too_large', 'The cover video is too large (4 MB max). Use a shorter, smaller clip.');
      return { ext: video, video: true };
    }
    if (file.data.length > config.limits.coverBytes) throw bad('cover_too_large', 'The cover image is too large (3 MB max).');
    const ext = isPng(file.data) ? '.png' : isJpg(file.data) ? '.jpg' : isWebp(file.data) ? '.webp' : null;
    if (!ext) throw bad('invalid_cover', 'The cover must be a PNG, JPG or WebP image, or a short MP4/WebM video.');
    return { ext };
  }
  function checkPreview(file) {
    if (/\.html?$/i.test(file.filename)) {
      if (file.data.length > 2 * 1048576) throw bad('preview_too_large', 'The preview HTML is too large (2 MB max).');
      if (!/<(html|body|div|script|style|svg|canvas|main|section)/i.test(file.data.toString('utf8', 0, 4000))) throw bad('invalid_preview', 'That does not look like an HTML file.');
      return { kind: 'html', files: [{ name: 'index.html', data: file.data }] };
    }
    if (/\.zip$/i.test(file.filename)) {
      if (file.data.length > config.limits.previewBytes) throw bad('preview_too_large', 'The preview bundle is too large (8 MB max).');
      if (!zip.isZip(file.data)) throw bad('invalid_preview', 'The preview bundle is not a valid ZIP.');
      let entries; try { entries = zip.listEntries(file.data); } catch (e) { throw bad('invalid_preview', e.message); }
      const items = []; let total = 0;
      for (const e of entries) {
        if (e.isDir) continue;
        const n = zip.safeName(e.name);
        if (n === 'skip') continue;
        if (n === null) throw bad('invalid_preview', `The bundle contains an unsafe path: ${e.name}`);
        items.push({ name: n, e });
      }
      let prefix = '';
      if (!items.some((i) => i.name === 'index.html')) {
        const tops = new Set(items.map((i) => i.name.split('/')[0]));
        if (tops.size === 1 && items.some((i) => i.name === `${[...tops][0]}/index.html`)) prefix = `${[...tops][0]}/`;
        else throw bad('invalid_preview', 'The bundle needs an index.html at its root.');
      }
      const files = [];
      for (const { name, e } of items) {
        const rel = prefix && name.startsWith(prefix) ? name.slice(prefix.length) : name;
        if (!rel) continue;
        if (!PREVIEW_EXT.has(path.extname(rel).toLowerCase())) throw bad('invalid_preview', `File type not allowed in a preview bundle: ${rel}`);
        let data; try { data = zip.readEntry(file.data, e, 8 * 1048576); } catch (err) { throw bad('invalid_preview', err.message); }
        total += data.length; if (total > 24 * 1048576) throw bad('preview_too_large', 'The bundle is too large once unpacked (24 MB).');
        files.push({ name: rel, data });
      }
      return { kind: 'bundle', files };
    }
    throw bad('invalid_preview', 'The preview must be a single .html file or a .zip bundle with an index.html.');
  }

  async function dropFiles(assetId, kind) {
    const rows = await repos.assets.filesFor(assetId, kind);
    for (const r of rows) { try { await storage.delete(r.storage_key); } catch { /* best effort */ } }
    await repos.assets.deleteFileRows(assetId, kind);
  }

  async function storeFiles(asset, files, parsed) {
    const patch = {};
    if (parsed.code) {
      const old = await repos.assets.filesFor(asset.id, 'code');
      const safe = path.basename(files.code.filename).replace(/[^\w.\-]+/g, '_');
      const key = `private/code/${asset.id}/${uuid()}-${safe}`;
      await storage.put(key, files.code.data, { contentType: 'application/zip' });
      await repos.assets.addFile({ assetId: asset.id, kind: 'code', storageKey: key, filename: safe, size: files.code.data.length, mime: 'application/zip', sha256: sha256(files.code.data) });
      for (const r of old) { try { await storage.delete(r.storage_key); } catch { /* ignore */ } await repos.assets.deleteFileRow(r.id); }
    }
    if (parsed.cover) {
      await dropFiles(asset.id, 'cover'); await dropFiles(asset.id, 'cover_video');
      const key = `public/covers/${asset.id}/${uuid()}${parsed.cover.ext}`;
      const mime = mimeOf(key);
      await storage.put(key, files.cover.data, { contentType: mime });
      await repos.assets.addFile({ assetId: asset.id, kind: parsed.cover.video ? 'cover_video' : 'cover', storageKey: key, filename: path.basename(key), size: files.cover.data.length, mime, sha256: sha256(files.cover.data) });
      if (parsed.cover.video) { patch.cover_video_key = key; patch.cover_key = null; } else { patch.cover_key = key; patch.cover_video_key = null; }
      patch.cover_status = 'ready'; patch.cover_note = parsed.packCover ? 'pack' : 'manual';
    }
    if (parsed.preview) {
      await dropFiles(asset.id, 'preview');
      const ver = require('node:crypto').randomBytes(6).toString('hex');
      for (const f of parsed.preview.files) {
        const key = `public/previews/${asset.id}/${ver}/${f.name}`;
        const mime = mimeOf(f.name);
        await storage.put(key, f.data, { contentType: mime });
        await repos.assets.addFile({ assetId: asset.id, kind: 'preview', storageKey: key, filename: f.name, size: f.data.length, mime });
      }
      patch.preview_entry = `${ver}/${parsed.preview.entry || 'index.html'}`;
      if (!parsed.cover) { const was = asset.coverStatus === 'ready' && asset.coverNote !== 'auto' && (asset.coverKey || asset.coverVideoKey); if (!was) { patch.cover_status = 'pending'; patch.cover_note = ''; } }
    }
    if (parsed.report) patch.pack_report = JSON.stringify(parsed.report);
    return patch;
  }

  function parseUploads(files) {
    const by = (f) => files.find((x) => x.field === f);
    const out = { files: {}, parsed: {}, meta: null };
    const code = by('code'); const cover = by('cover'); const preview = by('preview'); const pk = by('pack');
    if (pk) {
      if (!/\.zip$/i.test(pk.filename)) throw bad('invalid_pack', 'The pack must be a .zip file.');
      if (pk.data.length > config.limits.codeZipBytes) throw bad('pack_too_large', `The pack is too large (limit ${Math.round(config.limits.codeZipBytes / 1048576)} MB).`);
      let sc; try { sc = pack.scan(pk.data, { filename: pk.filename }); } catch (e) { if (e.packError) throw bad('invalid_pack', e.message); throw e; }
      if (sc.report.errors.length) { const err = bad('invalid_pack', sc.report.errors[0]); err.report = sc.report; throw err; }
      let b; try { b = pack.build(sc.plan); } catch (e) { if (e.packError) throw bad('invalid_pack', e.message); throw e; }
      const codeFile = { field: 'code', filename: `${slugify(sc.report.meta.title) || 'code'}.zip`, data: b.code };
      out.parsed.code = checkCode(codeFile); out.files.code = codeFile;
      if (b.preview) { out.parsed.preview = { kind: 'bundle', entry: b.preview.entry, files: b.preview.files }; out.files.preview = true; }
      if (b.cover) { const cf = { field: 'cover', filename: `cover${b.cover.ext}`, data: b.cover.data }; out.parsed.cover = checkCover(cf); out.parsed.packCover = true; out.files.cover = cf; }
      out.parsed.report = { ...sc.report, scannedAt: new Date().toISOString(), packName: pk.filename.slice(0, 120) };
      out.meta = sc.report.meta;
      return out;
    }
    if (code) { out.parsed.code = checkCode(code); out.files.code = code; }
    if (cover) { out.parsed.cover = checkCover(cover); out.files.cover = cover; }
    if (preview) { out.parsed.preview = checkPreview(preview); out.files.preview = preview; }
    return out;
  }

  async function ensurePublishable(asset, incoming) {
    const hasCode = incoming.code || (await repos.assets.latestFile(asset.id, 'code'));
    const hasLook = incoming.preview || incoming.cover || asset.previewEntry || asset.coverKey || asset.coverVideoKey;
    if (!hasCode) throw bad('publish_needs_code', 'Upload the code ZIP before publishing.');
    if (!hasLook) throw bad('publish_needs_preview', 'Add a live preview (HTML) or a cover image before publishing.');
    const hasCover = incoming.cover || asset.coverKey || asset.coverVideoKey;
    if (!hasCover) {
      if (asset.coverStatus === 'pending' && !incoming.preview) throw bad('publish_needs_cover', 'The cover is still being made. Wait a few seconds, then publish.');
      throw bad('publish_needs_cover', 'Every item needs a cover. Put a cover.png or cover.mp4 in the pack, upload a cover, or press "Make the cover again".');
    }
  }

  return {
    CATEGORIES, LICENSES, ACCENTS, present, urls,

    async createAsset(body, uploads) {
      const up = parseUploads(uploads);
      if (up.meta) { const m = up.meta; body = { title: m.title, summary: m.summary, description: m.description, tags: m.tags, techStack: m.techStack, category: m.category, license: 'standard', ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== '')) }; }
      const f = parseFields(body, null);
      if (await repos.assets.slugExists(f.slug)) throw conflict('slug_taken', 'Another item already uses that slug.');
      if ((f.status || 'draft') === 'published') {
        if (!up.parsed.code) throw bad('publish_needs_code', 'Upload the code ZIP before publishing.');
        if (!up.parsed.preview && !up.parsed.cover) throw bad('publish_needs_preview', 'Add a live preview (HTML) or a cover image before publishing.');
        if (!up.parsed.cover) throw bad('publish_needs_cover', 'Every item needs a cover. Add a cover image/video, or create it as a draft and publish once the cover is ready.');
      }
      const asset = await repos.assets.create({
        slug: f.slug, title: f.title, summary: f.summary, description: f.description, category: f.category, tags: f.tags, techStack: f.tech_stack,
        license: f.license, isFree: !!f.is_free, price: f.price || 0, status: f.status || 'draft', featured: !!f.featured, accent: f.accent,
      });
      try {
        const patch = await storeFiles(asset, up.files, up.parsed);
        if (Object.keys(patch).length) await repos.assets.update(asset.id, patch);
      } catch (e) { await this.deleteAsset(asset.id).catch(() => {}); throw e; }
      const made = await repos.assets.byId(asset.id);
      if (made.status === 'published' && !(made.coverKey || made.coverVideoKey)) { await repos.assets.update(made.id, { status: 'draft', published_at: null }); made.status = 'draft'; made.demotedNoCover = true; }
      return made;
    },

    async updateAsset(id, body, uploads) {
      const asset = await repos.assets.byId(id);
      if (!asset) throw notFound('That item does not exist.');
      const f = parseFields(body, asset);
      const up = parseUploads(uploads);
      if (f.slug && f.slug !== asset.slug && (await repos.assets.slugExists(f.slug, asset.id))) throw conflict('slug_taken', 'Another item already uses that slug.');
      const nextStatus = f.status || asset.status;
      if (nextStatus === 'published') await ensurePublishable(asset, up.parsed);
      const patch = { ...f, ...(await storeFiles(asset, up.files, up.parsed)) };
      if (f.status === 'published' && asset.status !== 'published') patch.published_at = new Date().toISOString();
      return repos.assets.update(id, patch);
    },

    async deleteAsset(id) {
      const rows = await repos.assets.filesFor(id);
      for (const r of rows) { try { await storage.delete(r.storage_key); } catch { /* best effort */ } }
      await repos.assets.delete(id);
    },

    /** Public shape for lists: only published assets. */
    async listPublic(q, { admin = false } = {}) {
      const page = Math.max(1, parseInt(q.page, 10) || 1);
      const limit = Math.min(48, Math.max(1, parseInt(q.limit, 10) || 12));
      // With paid items switched off the shop only ever lists free ones; the
      // "Paid" filter is ignored instead of showing items nobody can buy.
      const price = config.payment.enabled ? (q.price === 'free' ? true : q.price === 'paid' ? false : undefined) : true;
      const r = await repos.assets.list({ status: admin && q.drafts === '1' ? undefined : 'published', category: q.category || undefined, q: (q.q || '').trim() || undefined, free: price, tag: q.tag || undefined, featured: q.featured === '1', sort: q.sort, limit, offset: (page - 1) * limit });
      return { items: r.rows.map((a) => present(a, { admin: admin && q.drafts === '1' })), total: r.total, page, pages: Math.max(1, Math.ceil(r.total / limit)) };
    },
  };
}
module.exports = { create, CATEGORIES, LICENSES, ACCENTS, slugify };
