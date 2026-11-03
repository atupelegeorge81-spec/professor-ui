'use strict';
const path = require('node:path');
const zip = require('../util/zip');
const { forbidden, unauthorized, notFound, bad } = require('../util/errors');

const LANG = { '.html': 'html', '.htm': 'html', '.css': 'css', '.js': 'javascript', '.mjs': 'javascript', '.ts': 'typescript', '.tsx': 'tsx', '.jsx': 'jsx', '.json': 'json', '.md': 'markdown', '.svg': 'xml', '.vue': 'vue', '.py': 'python', '.php': 'php', '.txt': 'text', '.scss': 'scss' };
const TEXT = new Set(Object.keys(LANG).concat(['.yml', '.yaml', '.env', '.example', '.gitignore', '.config']));
const MAX_VIEW = 200 * 1024;
const SNIPPET_LINES = 12;

function create({ config, repos, storage }) {
  async function loadZip(asset) {
    const f = await repos.assets.latestFile(asset.id, 'code');
    if (!f) throw notFound('This item has no code file yet.');
    const buf = await storage.get(f.storage_key);
    return { buf, file: f, entries: zip.listEntries(buf).filter((e) => !e.isDir && zip.safeName(e.name) && zip.safeName(e.name) !== 'skip') };
  }
  const isText = (name) => TEXT.has(path.extname(name).toLowerCase()) || /^(readme|license|\.gitignore)/i.test(path.basename(name));
  const pickMain = (entries) => {
    const order = [/^index\.html$/i, /(^|\/)index\.html$/i, /(^|\/)(app|main|index)\.(jsx?|tsx?)$/i, /\.html$/i, /\.(jsx?|tsx?)$/i, /\.css$/i];
    for (const re of order) { const e = entries.find((x) => re.test(x.name) && isText(x.name)); if (e) return e; }
    return entries.find((e) => isText(e.name)) || entries[0];
  };

  return {
    async access(user, asset) {
      if (!user || user.readOnlyDemo) return { owned: false, source: null };
      const e = await repos.entitlements.get(user.id, asset.id);
      return { owned: !!(e && !e.revoked_at), source: e && !e.revoked_at ? e.source : null };
    },

    /** Authenticated download. 401 logged out, 403 unverified or not entitled. Returns { stream, size, filename }. */
    async open(user, asset, ip) {
      if (!user) throw unauthorized('Please log in to download.');
      if (user.readOnlyDemo) throw forbidden('demo_read_only', 'Downloads are unavailable in the read-only demo.');
      if (!user.emailVerified) throw forbidden('email_not_verified', 'Please confirm your email first.');
      if (asset.status !== 'published' && user.role !== 'admin') throw notFound('That item is not available.');
      const e = await repos.entitlements.get(user.id, asset.id);
      if (!(e && !e.revoked_at) && user.role !== 'admin') throw forbidden('not_entitled', asset.isFree ? 'Get this item for free first.' : 'Buy this item to download it.');
      const f = await repos.assets.latestFile(asset.id, 'code');
      if (!f) throw notFound('This item has no code file yet.');
      const { stream, size } = await storage.getStream(f.storage_key);
      await repos.downloads.record({ userId: user.id, assetId: asset.id, ip });
      return { stream, size: size || f.size, filename: `${asset.slug}.zip`, file: f };
    },

    /** Short-lived link (signed). Same checks as open(); the actual bytes are served by /storage/signed (local) or the bucket (s3). */
    async signedLink(user, asset, ip) {
      const o = await this.open(user, asset, ip);
      o.stream.destroy();
      return { url: await storage.getSignedUrl(o.file.storage_key, { expiresIn: 60, filename: o.filename }), expiresIn: 60 };
    },

    /** Code viewer. Locked items get a short snippet only, never the full code. */
    async viewer(user, asset, requested) {
      const { buf, entries } = await loadZip(asset);
      const files = entries.map((e) => ({ path: zip.safeName(e.name), size: e.size })).sort((a, b) => a.path.localeCompare(b.path));
      const acc = await this.access(user, asset);
      const unlocked = acc.owned || (user && !user.readOnlyDemo && user.role === 'admin');
      if (!unlocked) {
        const main = pickMain(entries);
        let content = '';
        if (main && isText(main.name)) {
          const lines = zip.readEntry(buf, main, MAX_VIEW).toString('utf8').split('\n').slice(0, SNIPPET_LINES);
          content = lines.join('\n');
        }
        return { locked: true, files, snippet: { path: main ? zip.safeName(main.name) : '', language: LANG[path.extname(main ? main.name : '').toLowerCase()] || 'text', content, truncated: true }, watermark: null };
      }
      const want = requested ? entries.find((e) => zip.safeName(e.name) === requested) : pickMain(entries);
      if (requested && !want) throw notFound('That file is not in this item.');
      let file = null;
      if (want) {
        const p = zip.safeName(want.name);
        if (!isText(want.name)) file = { path: p, language: 'binary', content: '', note: 'Binary file. Download the ZIP to use it.' };
        else if (want.size > MAX_VIEW) file = { path: p, language: LANG[path.extname(p).toLowerCase()] || 'text', content: '', note: 'File too large to show here. It is in the ZIP.' };
        else file = { path: p, language: LANG[path.extname(p).toLowerCase()] || 'text', content: zip.readEntry(buf, want, MAX_VIEW).toString('utf8') };
      }
      return { locked: false, files, file, watermark: user.email };
    },
  };
}
module.exports = { create };
