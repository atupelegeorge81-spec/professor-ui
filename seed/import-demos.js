'use strict';

// Manual demo-catalog importer. The server also runs it in the background on
// first boot when the settings marker is absent; this CLI is for reseeding,
// testing and admin reruns.
//
//   node seed/import-demos.js              import missing rows, archive nothing
//   node seed/import-demos.js --reset     archive the old 15 sample listings first
//   node seed/import-demos.js --limit 40  smoke test on the first N rows
//   node seed/import-demos.js --force     re-upload preview/code files for existing rows
const { createApp } = require('../server/app');
const { importDemos } = require('../server/services/demosImport');

(async () => {
  const app = createApp();
  await app.init();
  const options = {
    reset: process.argv.includes('--reset'),
    force: process.argv.includes('--force'),
    limit: 0,
  };
  const li = process.argv.indexOf('--limit');
  if (li > 0) options.limit = Number(process.argv[li + 1]) || 0;
  console.log('Importing demo catalog...');
  const result = await importDemos(app, options);
  console.log(JSON.stringify(result, null, 2));
  await app.close();
  process.exit(result.errors && result.errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
