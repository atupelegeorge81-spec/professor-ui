'use strict';

// Idempotent follow-up for the 2026-11-04 copy audits. The normal seed command
// deliberately skips existing assets, so update only the exact audited strings
// in these sample assets. Never reseed or overwrite unrelated custom work.
const zip = require('../server/util/zip');

const SEED_COPY_EDITS = {
  'launchpad-landing': [
    ['<h1>Ship your product <em>this week</em>.</h1>', '<h1>Deploy and track your product <em>from one dashboard</em>.</h1>'],
    ['<p>Launchpad gives small teams the deploys, analytics and feedback loop they need, without the setup.</p>', '<p>Deploy from GitHub, review traffic and collect customer feedback in one dashboard.</p>'],
    ['<div class="main"><div class="kpis">', '<div class="main"><small class="sample-label">Example metrics</small><div class="kpis">'],
    ['<h3>Safe by default</h3>', '<h3>Backups and role-based access</h3>'],
    ['<h3>Plays well</h3>', '<h3>Integrations</h3>'],
    ['<h3>Fast everywhere</h3>', '<h3>Global edge caching</h3>'],
    ['.main{flex:1;padding:20px}.kpis{', '.main{flex:1;padding:20px}.sample-label{display:block;color:var(--muted);font-size:12px;margin-bottom:10px}.kpis{'],
  ],
  'aurora-folio': [
    ['<p class="lead">Full stack developer from Dar es Salaam. I turn rough ideas into products people enjoy using.</p>', '<p class="lead">Full-stack developer in Dar es Salaam. Recent projects include a payments dashboard, a learning portal and a travel map.</p>'],
    ['<p class="chip"><span></span>Open for freelance work</p>', '<p class="chip"><span></span>Sample portfolio</p>'],
    ['<h1>Nia Kimaro builds fast, friendly web apps.</h1>', '<h1>Nia Kimaro builds web apps.</h1>'],
    ['<p>A classroom tool that teachers actually like.</p>', '<p>A classroom tool for lessons and assignments.</p>'],
  ],
  'magnetic-cursor': [
    ['<p>These buttons feel the pull of your pointer.</p>', '<p>Move your pointer over each button to see the magnetic hover effect.</p>'],
    ['<h1>Move closer.</h1>', '<h1>Magnetic buttons</h1>'],
  ],
  'devtool-docs': [
    ['<p class="lead">Add Pulse to a Node project in under a minute.</p>', '<p class="lead">Install Pulse in a Node.js project and follow the setup example.</p>'],
  ],
  'pricing-toggle': [
    ['<h1>Simple pricing</h1>', '<h1>Pricing plans</h1>'],
    ['<p class="sub">Start free. Upgrade when you grow.</p>', '<p class="sub">Compare monthly and yearly billing.</p>'],
  ],
  'terminal-folio': [
    ['Currently: making payments feel simple.', 'Currently: building a payments dashboard.'],
    ['<span class="d">replies within a day</span>', '<span class="d">sample contact information</span>'],
  ],
};

function applyEdits(text, edits) {
  let changed = false;
  for (const [before, after] of edits) {
    if (!text.includes(before)) continue;
    text = text.split(before).join(after);
    changed = true;
  }
  return { text, changed };
}

function updateCodeZip(data, edits) {
  if (!zip.isZip(data)) return null;
  const entries = zip.listEntries(data);
  const files = [];
  let changed = false;
  for (const entry of entries) {
    if (entry.isDir) continue;
    let content = zip.readEntry(data, entry, 8 * 1048576);
    if (entry.name === 'index.html' || entry.name === 'style.css' || entry.name === 'script.js') {
      const result = applyEdits(content.toString('utf8'), edits);
      if (result.changed) {
        content = Buffer.from(result.text);
        changed = true;
      }
    }
    files.push({ name: entry.name, data: content });
  }
  return changed ? createZipWithSameEntries(files) : null;
}

// Kept as a small wrapper so the update path is explicit about preserving every
// non-text entry in the existing source archive.
function createZipWithSameEntries(files) {
  const { createZip } = zip;
  return createZip(files);
}

async function syncSeedCopy(app) {
  const { repos, storage, services } = app;
  const updated = [];
  const skipped = [];
  for (const [slug, edits] of Object.entries(SEED_COPY_EDITS)) {
    const asset = await repos.assets.bySlug(slug);
    if (!asset || !asset.isDemo) { skipped.push(slug); continue; }
    const uploads = [];

    const previewRows = await repos.assets.filesFor(asset.id, 'preview');
    const preview = previewRows.find((file) => file.filename === 'index.html');
    if (preview) {
      const current = await storage.get(preview.storage_key);
      const result = applyEdits(current.toString('utf8'), edits);
      if (result.changed) uploads.push({ field: 'preview', filename: 'index.html', data: Buffer.from(result.text) });
    }

    const code = await repos.assets.latestFile(asset.id, 'code');
    if (code) {
      const current = await storage.get(code.storage_key);
      const replacement = updateCodeZip(current, edits);
      if (replacement) uploads.push({ field: 'code', filename: `${slug}.zip`, data: replacement });
    }

    if (!uploads.length) { skipped.push(slug); continue; }
    // Catalog's normal update path versions the files and leaves the asset row,
    // accounts, orders, entitlements, downloads and reviews intact.
    await services.catalog.updateAsset(asset.id, {}, uploads);
    updated.push(slug);
  }
  return { updated, skipped };
}

module.exports = { SEED_COPY_EDITS, applyEdits, updateCodeZip, syncSeedCopy };
