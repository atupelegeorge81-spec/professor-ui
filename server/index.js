'use strict';
const { createApp } = require('./app');

(async () => {
  const app = createApp();
  await app.init();
  try {
    const support = await require('./services/support').ensureSupportEmail(app);
    if (support.changed) console.log('  support email configured');
  } catch (e) {
    console.error(`  support email setup failed: ${e.message}`);
  }
  try {
    const copySync = await require('../seed/sync-copy').syncSeedCopy(app);
    if (copySync.updated.length) console.log(`  sample copy updated: ${copySync.updated.join(', ')}`);
  } catch (e) {
    // A content refresh must not prevent the application itself from starting.
    console.error(`  sample copy sync failed: ${e.message}`);
  }
  // The live demo catalog (built by the UI live-kit pipeline) is idempotent and
  // imported in the background so a slow batch never blocks the HTTP listener.
  // reset=true archives the old sample listings on this first import; rows,
  // accounts, orders and reviews are archived, never deleted.
  require('./services/demosImport').importDemos(app, { reset: true })
    .then((r) => { if (!r.skipped) console.log(`  demo catalog: ${r.created} new, ${r.updated} updated, ${r.archived} archived, ${r.errors.length} errors`); })
    .catch((e) => console.error(`  demo catalog import failed: ${e.message}`));
  const host = process.env.HOST || (app.config.production ? '0.0.0.0' : '127.0.0.1');
  const port = await app.listen(app.config.port, host);
  console.log(`\n  ${app.config.store.name} is running at ${app.config.appUrl.replace(/:\d+$/, '')}:${port}`);
  console.log(`  database: ${app.db.dialect} | storage: ${app.storage.driver} | email: ${app.mailer.driver} | payments: ${app.payments.name} | google: ${app.services.auth.googleEnabled() ? 'on' : 'off'}`);
  if (app.config.devMailbox) console.log(`  dev mailbox: ${app.config.appUrl.replace(/:\d+$/, '')}:${port}/dev/mailbox`);
  const stop = async () => { await app.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
})().catch((e) => { console.error(e.message); process.exit(1); });
