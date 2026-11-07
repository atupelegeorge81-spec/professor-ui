// Starts the app on a throwaway, seeded database for screenshots and visual checks.
//   node scripts/serve-dev.js [port]     prints "READY <port>" and "CONTEXT {json}" then keeps running.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const DIR = process.env.PUI_SHOT_DIR || path.join(ROOT, '.shot-data');
const env = { __noEnvFile: true, NODE_ENV: 'development', DATABASE_URL: `sqlite:${DIR}/shots.db`, DATA_DIR: DIR, STORAGE_LOCAL_DIR: `${DIR}/storage`, SESSION_SECRET: 's'.repeat(40), ADMIN_EMAIL: 'admin@professor-ui.local', ADMIN_PASSWORD: 'ChangeMe-Admin-123', RATE_LIMIT_SCALE: '1000', DEV_MAILBOX: '1', APP_URL: `http://127.0.0.1:${process.argv[2] || 4100}` };

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  if (!fs.existsSync(`${DIR}/shots.db`) || process.env.PUI_RESEED) {
    fs.rmSync(`${DIR}/shots.db`, { force: true }); fs.rmSync(`${DIR}/storage`, { recursive: true, force: true });
    const r = spawnSync(process.execPath, ['seed/seed.js'], { cwd: ROOT, env: { ...process.env, ...env, NODE_ENV: 'development' }, encoding: 'utf8' });
    if (r.status !== 0) { console.error(r.stdout, r.stderr); process.exit(1); }
  }
  const { createApp } = require('../server/app');
  const app = createApp({ ...env, PORT: process.argv[2] || 4100 });
  await app.init();
  const port = await app.listen(Number(process.argv[2] || 4100), process.env.HOST || undefined);
  const { repos } = app;
  const all = (await repos.assets.list({ status: 'published', limit: 100 })).rows;
  const paid = all.filter((a) => !a.isFree); const free = all.filter((a) => a.isFree);
  const users = (await repos.users.list({ limit: 100 })).rows.filter((u) => u.is_demo);
  let member = null; let best = -1;
  for (const u of users) { const n = (await repos.entitlements.forUser(u.id)).length; const o = (await repos.orders.listForUser(u.id)).filter((x) => x.status === 'paid').length; if (o > 0 && n + o * 2 > best) { best = n + o * 2; member = u; } }
  const orders = (await repos.orders.listForUser(member.id)).filter((o) => o.status === 'paid');
  const ownedIds = new Set(await repos.entitlements.idsForUser(member.id));
  const ctx = {
    port, member: { email: member.email, password: 'Demo-Pass-123' }, admin: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
    paidSlug: paid[0].slug, freeSlug: free[0] && free[0].slug, assetId: paid[0].id, orderNumber: orders[0].number,
    ownedSlug: (all.find((a) => ownedIds.has(a.id) && !a.isFree) || all.find((a) => ownedIds.has(a.id))).slug,
    unownedPaidSlug: (paid.find((a) => !ownedIds.has(a.id)) || paid[0]).slug,
  };
  console.log(`READY ${port}`); console.log(`CONTEXT ${JSON.stringify(ctx)}`);
})().catch((e) => { console.error(e); process.exit(1); });
