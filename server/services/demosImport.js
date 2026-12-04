'use strict';

/**
 * Idempotent importer for the 3,801 ready UI-verse demos built by the live-kit
 * pipeline. Each listing gets:
 *   - a free published catalog row (`public/previews/<id>/v1/index.html`)
 *   - the self-playing live HTML preview iframe uses /p/<id>/v1/index.html
 *   - a code ZIP with the original component (`private/code/<id>/v1/<slug>.zip`)
 *
 * It bypasses the service-layer "cover required to publish" gate on purpose:
 * these listings use a real live iframe preview on cards and on the detail
 * device switcher (desktop / tablet / mobile), so a static cover image would
 * only hide the animation. Rows created here keep `is_demo = 0`; the 15 old
 * sample listings are archived (status='archived') rather than deleted, so
 * accounts, entitlements, reviews and orders stay intact.
 *
 * Safety: the settings row `demos.imported.v2` records progress; reruns skip
 * rows that already exist. Use `--reset` (manual CLI only) to archive the old
 * sample catalog and refresh rows.
 */
const fs = require('node:fs');
const path = require('node:path');
const { createZip } = require('../util/zip');
const { sha256 } = require('../util/crypto');

const DIR = path.join(__dirname, '..', '..', 'seed', 'demos');
const MANIFEST = path.join(DIR, 'manifest.csv');
const DEMO_DIR = path.join(DIR, 'demo');
const SOURCE_DIR = path.join(DIR, 'source');

const CATEGORY_BY_TYPE = {
  button: 'buttons-animations', loader: 'buttons-animations', toggle: 'buttons-animations', tooltip: 'buttons-animations',
  card: 'ui-components', input: 'ui-components', checkbox: 'ui-components', other: 'ui-components',
};
const ACCENT_BY_TYPE = {
  button: 'lime', loader: 'teal', toggle: 'lime', tooltip: 'amber',
  card: 'amber', input: 'blue', checkbox: 'violet', other: 'violet',
};
const STATUS_LABEL = { PASS: 'test passed', FAILED: 'test failed', BLOCKED: 'blocked at build', PENDING: 'test pending', UNTESTED: 'untested' };

function parseManifest() {
  const text = fs.readFileSync(MANIFEST, 'utf8');
  const lines = text.split(/\r?\n/).filter(Boolean);
  const header = lines.shift().split(',');
  return lines.map((line) => {
    const cells = []; let cur = ''; let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) { cells.push(cur); cur = ''; }
      else cur += ch;
    }
    cells.push(cur);
    const row = {};
    header.forEach((h, i) => { row[h] = (cells[i] || '').trim(); });
    row.tags = String(row.tags || '').split('|').filter(Boolean);
    return row;
  });
}

function titleFor(slug, type) {
  let body = slug.replace(/^galaxy-/, '').replace(new RegExp(`^${type}s?-`), '');
  return body.split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : '')).join(' ').slice(0, 80);
}

function readme(row) {
  return `# ${titleFor(row.slug, row.type)}\n\n${row.type} component from the Uiverse / galaxy registry.\n\n- Author: ${row.author}\n- License: ${row.license}\n- Live preview: the self-playing demo on this listing hovers, presses and resets automatically.\n- Test status: ${STATUS_LABEL[row.status] || row.status}${row.reason ? ` (${row.reason})` : ''}\n\nOpen \`index.html\` to inspect the original component markup and styles.\n`;
}

async function importDemos(app, options = {}) {
  const { repos, storage } = app;
  const force = !!options.force;
  const reset = !!options.reset;
  const limit = Number(options.limit) || 0;
  const existingKey = await repos.settings.get('demos.imported.v2', '');
  if (existingKey && !force && !reset) {
    return { skipped: true, count: Number(existingKey) || 0, message: 'demo catalog already imported' };
  }

  const rows = parseManifest();
  const manifestSlugs = new Set(rows.map((r) => r.slug));
  const result = { created: 0, updated: 0, archived: 0, skipped: 0, errors: [] };

  if (reset) {
    // Archive every published listing that is not part of this manifest.
    // Rows are never deleted: accounts, entitlements, reviews and orders stay
    // intact; old previews/code remain in storage but leave the public catalog.
    let offset = 0;
    for (;;) {
      const { rows: batch } = await repos.assets.list({ status: 'published', limit: 500, offset });
      if (!batch.length) break;
      for (const a of batch) {
        if (!manifestSlugs.has(a.slug)) {
          await repos.assets.update(a.id, { status: 'archived', published_at: null });
          result.archived += 1;
        }
      }
      if (batch.length < 500) break;
      offset += 500;
    }
  }

  const target = limit ? rows.slice(0, limit) : rows;
  for (const row of target) {
    try {
      const demoPath = path.join(DEMO_DIR, `${row.slug}.html`);
      const sourcePath = path.join(SOURCE_DIR, `${row.slug}.html`);
      if (!fs.existsSync(demoPath) || !fs.existsSync(sourcePath)) { result.skipped += 1; continue; }

      let asset = await repos.assets.bySlug(row.slug);
      const tags = [...new Set([`test:${row.status.toLowerCase()}`, row.type, row.author, ...row.tags.slice(0, 4)])].slice(0, 8);
      const summary = `${row.type} by ${row.author} · live self-playing preview · ${STATUS_LABEL[row.status] || row.status}`;
      const description = `${summary}. Source: galaxy/Uiverse registry. License: ${row.license}.`;

      if (!asset) {
        asset = await repos.assets.create({
          slug: row.slug,
          title: titleFor(row.slug, row.type),
          summary,
          description,
          category: CATEGORY_BY_TYPE[row.type] || 'ui-components',
          tags,
          techStack: ['html', 'css', row.type],
          license: row.license === 'open' ? 'open' : 'standard',
          isFree: true,
          price: 0,
          status: 'published',
          previewEntry: 'v1/index.html',
          accent: ACCENT_BY_TYPE[row.type] || 'violet',
          featured: false,
          isDemo: 0,
        });
        result.created += 1;
      } else {
        await repos.assets.update(asset.id, { status: 'published', summary, description, tags, category: CATEGORY_BY_TYPE[row.type] || 'ui-components', previewEntry: 'v1/index.html', is_demo: 0 });
        result.updated += 1;
      }

      const demoBuf = fs.readFileSync(demoPath);
      const demoKey = `public/previews/${asset.id}/v1/index.html`;
      await storage.put(demoKey, demoBuf, { contentType: 'text/html; charset=utf-8' });
      const demoFiles = await repos.assets.filesFor(asset.id, 'preview');
      if (!demoFiles.some((f) => f.storage_key === demoKey)) {
        await repos.assets.addFile({ assetId: asset.id, kind: 'preview', storageKey: demoKey, filename: 'index.html', size: demoBuf.length, mime: 'text/html; charset=utf-8', sha256: sha256(demoBuf) });
      }

      const sourceBuf = fs.readFileSync(sourcePath);
      const codeZip = createZip([
        { name: 'index.html', data: sourceBuf },
        { name: 'README.md', data: Buffer.from(readme(row), 'utf8') },
      ]);
      const codeKey = `private/code/${asset.id}/v1/${row.slug}.zip`;
      await storage.put(codeKey, codeZip, { contentType: 'application/zip' });
      const codeFiles = await repos.assets.filesFor(asset.id, 'code');
      if (!codeFiles.some((f) => f.storage_key === codeKey)) {
        await repos.assets.addFile({ assetId: asset.id, kind: 'code', storageKey: codeKey, filename: `${row.slug}.zip`, size: codeZip.length, mime: 'application/zip', sha256: sha256(codeZip) });
      }

      if ((result.created + result.updated) % 250 === 0) console.log(`  demos imported: ${result.created + result.updated}`);
    } catch (e) {
      result.errors.push({ slug: row.slug, message: e.message });
      if (result.errors.length <= 5) console.error(`  demo import error ${row.slug}: ${e.message}`);
    }
  }

  await repos.settings.set('demos.imported.v2', String(result.created + result.updated));
  return result;
}

module.exports = { importDemos, CATEGORY_BY_TYPE };
