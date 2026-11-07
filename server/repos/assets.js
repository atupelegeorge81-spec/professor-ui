'use strict';
const { uuid } = require('../util/crypto');
const { now, flag, setClause } = require('./util');

const ALLOWED = ['slug', 'title', 'summary', 'description', 'category', 'tags', 'tech_stack', 'license', 'is_free', 'price', 'status', 'cover_key', 'cover_video_key', 'cover_status', 'cover_note', 'pack_report', 'preview_entry', 'featured', 'accent', 'published_at', 'is_demo', 'created_at'];
const parse = (s) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; } };

function map(r) {
  if (!r) return r;
  return {
    id: r.id, slug: r.slug, title: r.title, summary: r.summary, description: r.description, category: r.category,
    tags: parse(r.tags), techStack: parse(r.tech_stack), license: r.license, isFree: !!r.is_free, price: Number(r.price),
    status: r.status, coverKey: r.cover_key, coverVideoKey: r.cover_video_key || null, coverStatus: r.cover_status || null, coverNote: r.cover_note || null, packReport: r.pack_report || null, previewEntry: r.preview_entry, featured: !!r.featured, accent: r.accent,
    views: Number(r.views), isDemo: !!r.is_demo, createdAt: r.created_at, updatedAt: r.updated_at, publishedAt: r.published_at,
    owners: r.owners === undefined ? undefined : Number(r.owners),
    ratingAvg: r.rating_avg === undefined || r.rating_avg === null ? null : Math.round(Number(r.rating_avg) * 10) / 10,
    ratingCount: r.rating_count === undefined ? undefined : Number(r.rating_count),
    downloads: r.download_count === undefined ? undefined : Number(r.download_count),
  };
}

const SELECT = `SELECT a.*,
  (SELECT COUNT(*) FROM entitlements e WHERE e.asset_id = a.id AND e.revoked_at IS NULL) AS owners,
  (SELECT AVG(r.rating) FROM reviews r WHERE r.asset_id = a.id AND r.status = 'published') AS rating_avg,
  (SELECT COUNT(*) FROM reviews r WHERE r.asset_id = a.id AND r.status = 'published') AS rating_count,
  (SELECT COUNT(*) FROM downloads d WHERE d.asset_id = a.id) AS download_count
  FROM assets a`;

module.exports = (db) => ({
  map,
  async create(data) {
    const id = uuid(); const t = now();
    await db.run(`INSERT INTO assets (id,slug,title,summary,description,category,tags,tech_stack,license,is_free,price,status,cover_key,preview_entry,featured,accent,views,is_demo,created_at,updated_at,published_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?)`,
    [id, data.slug, data.title, data.summary || '', data.description || '', data.category, JSON.stringify(data.tags || []), JSON.stringify(data.techStack || []),
      data.license || 'standard', flag(data.isFree), data.isFree ? 0 : data.price || 0, data.status || 'draft', data.coverKey || null, data.previewEntry || null,
      flag(data.featured), data.accent || 'violet', flag(data.isDemo), data.createdAt || t, t, data.status === 'published' ? (data.publishedAt || t) : null]);
    return this.byId(id);
  },
  async update(id, patch) {
    const p = { ...patch };
    for (const k of ['tags', 'tech_stack']) if (Array.isArray(p[k])) p[k] = JSON.stringify(p[k]);
    for (const k of ['is_free', 'featured', 'is_demo']) if (p[k] !== undefined) p[k] = flag(p[k]);
    const s = setClause(p, ALLOWED);
    if (s) await db.run(`UPDATE assets SET ${s.sql}, updated_at = ? WHERE id = ?`, [...s.params, now(), id]);
    return this.byId(id);
  },
  async byId(id) { return map(await db.get(`${SELECT} WHERE a.id = ?`, [id])); },
  async bySlug(slug) { return map(await db.get(`${SELECT} WHERE a.slug = ?`, [slug])); },
  slugExists: async (slug, exceptId = null) => !!(await db.get('SELECT 1 AS x FROM assets WHERE slug = ? AND id <> ?', [slug, exceptId || ''])),
  delete: (id) => db.run('DELETE FROM assets WHERE id = ?', [id]),
  deleteDemo: () => db.run('DELETE FROM assets WHERE is_demo = 1'),
  incrementViews: (id) => db.run('UPDATE assets SET views = views + 1 WHERE id = ?', [id]),

  /** Public/admin listing. opts: status, category, q, free (true|false), tag, featured, sort, limit, offset, ids */
  async list(o = {}) {
    const w = []; const p = [];
    if (o.status) { w.push('a.status = ?'); p.push(o.status); }
    if (o.category) { w.push('a.category = ?'); p.push(o.category); }
    if (o.free === true) w.push('a.is_free = 1');
    if (o.free === false) w.push('a.is_free = 0');
    if (o.featured) w.push('a.featured = 1');
    if (o.tag) { w.push('LOWER(a.tags) LIKE ?'); p.push(`%"${String(o.tag).toLowerCase()}"%`); }
    if (o.q) {
      const like = `%${String(o.q).toLowerCase()}%`;
      w.push('(LOWER(a.title) LIKE ? OR LOWER(a.summary) LIKE ? OR LOWER(a.tags) LIKE ? OR LOWER(a.tech_stack) LIKE ? OR LOWER(a.category) LIKE ?)');
      p.push(like, like, like, like, like);
    }
    if (o.ids && o.ids.length) { w.push(`a.id IN (${o.ids.map(() => '?').join(',')})`); p.push(...o.ids); }
    if (o.ids && !o.ids.length) return { total: 0, rows: [] };
    const where = w.length ? `WHERE ${w.join(' AND ')}` : '';
    const order = {
      newest: 'a.created_at DESC', popular: 'owners DESC, a.views DESC', 'price-asc': 'a.price ASC, a.created_at DESC',
      'price-desc': 'a.price DESC, a.created_at DESC', rating: 'rating_avg DESC, rating_count DESC', title: 'LOWER(a.title) ASC',
    }[o.sort || 'newest'] || 'a.created_at DESC';
    const total = Number((await db.get(`SELECT COUNT(*) AS n FROM assets a ${where}`, p)).n);
    const rows = (await db.all(`${SELECT} ${where} ORDER BY ${order}, a.id ASC LIMIT ? OFFSET ?`, [...p, o.limit || 24, o.offset || 0])).map(map);
    return { total, rows };
  },
  async categoryCounts() {
    return db.all("SELECT category, COUNT(*) AS n FROM assets WHERE status = 'published' GROUP BY category");
  },
  async freeCount() { return Number((await db.get("SELECT COUNT(*) AS n FROM assets WHERE status = 'published' AND is_free = 1")).n); },
  async allTags() {
    const rows = await db.all("SELECT tags FROM assets WHERE status = 'published'");
    const c = {}; rows.forEach((r) => parse(r.tags).forEach((t) => { c[t] = (c[t] || 0) + 1; }));
    return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([tag, n]) => ({ tag, n }));
  },

  // files
  async addFile({ assetId, kind, storageKey, filename, size, mime, sha256 }) {
    const id = uuid();
    await db.run('INSERT INTO asset_files (id,asset_id,kind,storage_key,filename,size,mime,sha256,created_at) VALUES (?,?,?,?,?,?,?,?,?)', [id, assetId, kind, storageKey, filename, size, mime, sha256 || null, now()]);
    return id;
  },
  filesFor: (assetId, kind = null) => (kind
    ? db.all('SELECT * FROM asset_files WHERE asset_id = ? AND kind = ? ORDER BY created_at DESC, id DESC', [assetId, kind])
    : db.all('SELECT * FROM asset_files WHERE asset_id = ? ORDER BY created_at DESC, id DESC', [assetId])),
  latestFile: (assetId, kind) => db.get('SELECT * FROM asset_files WHERE asset_id = ? AND kind = ? ORDER BY created_at DESC, id DESC LIMIT 1', [assetId, kind]),
  deleteFileRows: (assetId, kind) => db.run('DELETE FROM asset_files WHERE asset_id = ? AND kind = ?', [assetId, kind]),
  deleteFileRow: (id) => db.run('DELETE FROM asset_files WHERE id = ?', [id]),
  fileByKey: (key) => db.get('SELECT * FROM asset_files WHERE storage_key = ?', [key]),
});
