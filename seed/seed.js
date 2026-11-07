'use strict';
// npm run seed            -> admin (from ADMIN_EMAIL / ADMIN_PASSWORD), demo members, 15 real assets, sample orders and reviews
// npm run seed:reset      -> deletes everything marked demo (assets, files, members, orders, reviews) and keeps the admin
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../server/app');
const { createZip } = require('../server/util/zip');
const { hashPassword } = require('../server/util/crypto');

const DIR = path.join(__dirname, 'assets');
const DEMO_PASSWORD = 'Demo-Pass-123';
const FIRST = ['Asha', 'Juma', 'Neema', 'Peter', 'Zawadi', 'Baraka', 'Rehema', 'Hamisi', 'Grace', 'Daudi', 'Mariam', 'Kelvin', 'Fatuma', 'Emmanuel', 'Salma', 'Isaack', 'Joyce', 'Omari', 'Upendo', 'Said', 'Lilian', 'Ramadhani', 'Beatrice', 'Hassan', 'Witness', 'Amani', 'Esther', 'Yusuf', 'Catherine', 'Elia'];
const LAST = ['Mrema', 'Bakari', 'Lyimo', 'Mushi', 'Komba', 'Mwakyusa', 'Massawe', 'Kimaro', 'Nyerere', 'Msuya', 'Mollel', 'Shayo', 'Mtui', 'Swai', 'Kessy', 'Mwita', 'Chacha', 'Mgaya', 'Haule', 'Ngowi'];
const REVIEWS = [
  [5, 'Clean code and it worked the first time. Saved me a whole weekend.'], [5, 'The preview matched exactly what I downloaded. Easy to restyle with the CSS variables.'],
  [5, 'Great structure, readable names and no dependencies. Exactly what I wanted.'], [4, 'Very good. I only wished for a bit more documentation in the README.'],
  [5, 'Used it for a client project and they loved it. Worth every shilling.'], [4, 'Solid component, responsive on my phone too. Would buy more from here.'],
  [5, 'Smooth animations and it respects reduced motion, which most kits forget.'], [3, 'Looks great, though I had to change a few things to fit my layout.'],
  [5, 'Simple to understand and easy to extend. The code is tidy.'], [4, 'Nice work. Took ten minutes to drop into my project.'],
];

// Small deterministic PRNG so the demo data is the same on every run.
let seedState = 20261031;
const rnd = () => { seedState = (seedState * 1664525 + 1013904223) % 4294967296; return seedState / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const daysAgo = (n, h = 12) => new Date(Date.now() - n * 86400e3 - (24 - h) * 3600e3 * rnd()).toISOString();

function inline(dir) {
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(dir, 'style.css'), 'utf8');
  const js = fs.readFileSync(path.join(dir, 'script.js'), 'utf8');
  return html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}</style>`).replace('<script src="script.js"></script>', () => `<script>\n${js}</script>`);
}

function readme(meta, slug) {
  return `# ${meta.title}\n\n${meta.summary}\n\n## Use it\n\n1. Unzip the folder.\n2. Open \`index.html\` in a browser, or serve the folder with any static server.\n3. Edit the text in \`index.html\`, the colours at the top of \`style.css\` and the behaviour in \`script.js\`.\n\nNo build step and no dependencies.\n\n## Files\n\n- \`index.html\` the markup\n- \`style.css\` the styles (colours are CSS variables in :root)\n- \`script.js\` the behaviour\n- \`LICENSE.txt\` how you may use this code\n\nDownloaded from Professor UI (${slug}).\n`;
}
function licenseText(meta) {
  const l = { standard: 'Standard license: use this code in personal and client projects. You may not resell or redistribute the source files on their own.', extended: 'Extended license: use this code in products you sell. You may not resell or redistribute the source files on their own.', open: 'MIT license: use, change and share freely as long as this notice stays with the code.' }[meta.license];
  return `${meta.title}\n\n${l}\n\nSee /license on the site for the full terms.\n`;
}

async function main() {
  const reset = process.argv.includes('--reset-demo');
  const app = createApp();
  await app.init();
  const { repos, services, config } = app;
  try {
    if (reset) {
      const r = await services.admin.clearDemo();
      console.log(`Demo data removed (${r.assets} assets, plus demo members, orders, reviews and downloads).`);
      return;
    }

    // ---- admin ----
    if (!config.admin.email || !config.admin.password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env (or the environment) before seeding.');
    const admin = await services.auth.ensureAdmin({ email: config.admin.email, password: config.admin.password });
    console.log(`Admin ready: ${admin.email}`);

    // ---- assets ----
    const existing = new Set((await repos.assets.list({ limit: 500 })).rows.map((a) => a.slug));
    const made = [];
    const slugs = fs.readdirSync(DIR).filter((s) => fs.existsSync(path.join(DIR, s, 'meta.json'))).sort();
    for (const [i, slug] of slugs.entries()) {
      if (existing.has(slug)) { made.push({ asset: await repos.assets.bySlug(slug), meta: JSON.parse(fs.readFileSync(path.join(DIR, slug, 'meta.json'), 'utf8')), skipped: true }); continue; }
      const dir = path.join(DIR, slug);
      const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
      const code = createZip([
        { name: 'index.html', data: fs.readFileSync(path.join(dir, 'index.html')) }, { name: 'style.css', data: fs.readFileSync(path.join(dir, 'style.css')) },
        { name: 'script.js', data: fs.readFileSync(path.join(dir, 'script.js')) }, { name: 'README.md', data: readme(meta, slug) }, { name: 'LICENSE.txt', data: licenseText(meta) },
      ]);
      const a = await services.catalog.createAsset({
        title: meta.title, slug, category: meta.category, summary: meta.summary, description: meta.description, tags: meta.tags, techStack: meta.techStack,
        license: meta.license, isFree: meta.isFree, price: meta.price, accent: meta.accent, featured: meta.featured, status: 'draft',
      }, [{ field: 'code', filename: `${slug}.zip`, data: code }, { field: 'preview', filename: 'index.html', data: Buffer.from(inline(dir)) }]);
      const when = daysAgo(55 - i * 3);
      await repos.assets.update(a.id, { is_demo: true, status: 'published', created_at: when, published_at: when });   // sample items keep their live-preview cards (real uploads need a cover)
      made.push({ asset: await repos.assets.byId(a.id), meta });
      console.log(`  asset ${slug} (${meta.isFree ? 'free' : meta.price + ' ' + config.store.currency})`);
    }

    // ---- demo members, orders, reviews ----
    if (config.production && !/^(1|true|yes)$/i.test(process.env.SEED_DEMO_ACTIVITY || '')) {
      console.log('Demo users, orders and reviews omitted in production.');
    } else if ((await repos.users.list({ q: '@demo.professor-ui.dev', limit: 1 })).total === 0) {
      const hash = await hashPassword(DEMO_PASSWORD);
      const members = [];
      for (let i = 0; i < 30; i++) {
        const name = `${FIRST[i]} ${LAST[(i * 7) % LAST.length]}`;
        const u = await repos.users.create({ email: `${name.toLowerCase().replace(' ', '.')}@demo.professor-ui.dev`, name, passwordHash: hash, emailVerified: true, isDemo: true, createdAt: daysAgo(Math.floor(rnd() * 58) + 1) });
        members.push(u);
      }
      let orders = 0; let gets = 0; let reviews = 0; let downloads = 0;
      for (const { asset, meta } of made) {
        const owners = members.slice().sort(() => rnd() - 0.5).slice(0, Math.min(members.length, meta.owners || 6));
        for (const [n, u] of owners.entries()) {
          const day = Math.floor(rnd() * 30);
          const at = daysAgo(day);
          if (asset.isFree) {
            await repos.entitlements.grant({ userId: u.id, assetId: asset.id, source: 'free', isDemo: true, createdAt: at }); gets++;
          } else {
            const refunded = n === 0 && made.indexOf(made.find((m) => m.asset.id === asset.id)) % 4 === 1;
            const o = await repos.orders.create({ userId: u.id, customerEmail: u.email, customerName: u.name, assetId: asset.id, assetTitle: asset.title, amount: asset.price, currency: config.store.currency, status: refunded ? 'refunded' : 'paid', provider: 'mock', providerRef: 'mock_demo', cardBrand: pick(['Visa', 'Mastercard']), cardLast4: String(1000 + Math.floor(rnd() * 8999)), isDemo: true, createdAt: at, paidAt: at, refundedAt: refunded ? daysAgo(Math.max(0, day - 2)) : null });
            orders++;
            if (!refunded) await repos.entitlements.grant({ userId: u.id, assetId: asset.id, source: 'purchase', orderId: o.id, isDemo: true, createdAt: at });
            else await repos.entitlements.grant({ userId: u.id, assetId: asset.id, source: 'purchase', orderId: o.id, isDemo: true, createdAt: at }).then(() => repos.entitlements.revokeByOrder(o.id));
            if (refunded) continue;
          }
          const dl = 1 + Math.floor(rnd() * 3);
          for (let k = 0; k < dl; k++) { await repos.downloads.record({ userId: u.id, assetId: asset.id, isDemo: true, createdAt: daysAgo(Math.max(0, day - k)) }); downloads++; }
          if (rnd() < 0.38) { const [rating, body] = REVIEWS[Math.floor(rnd() * REVIEWS.length)]; await repos.reviews.upsert({ assetId: asset.id, userId: u.id, authorName: `${u.name.split(' ')[0]} ${u.name.split(' ')[1][0]}.`, rating, body, isDemo: true, createdAt: at }); reviews++; }
        }
        // a few extra downloads of free items by people who just browsed
      }
      // A failed and a pending order so admin screens show every status.
      const paid = made.filter((m) => !m.asset.isFree);
      const f = await repos.orders.create({ userId: members[3].id, customerEmail: members[3].email, customerName: members[3].name, assetId: paid[0].asset.id, assetTitle: paid[0].asset.title, amount: paid[0].asset.price, currency: config.store.currency, status: 'failed', provider: 'mock', failureReason: 'Your card was declined.', cardBrand: 'Visa', cardLast4: '0002', isDemo: true, createdAt: daysAgo(1) });
      await repos.orders.create({ userId: members[8].id, customerEmail: members[8].email, customerName: members[8].name, assetId: paid[2].asset.id, assetTitle: paid[2].asset.title, amount: paid[2].asset.price, currency: config.store.currency, status: 'pending', provider: 'mock', isDemo: true, createdAt: daysAgo(0) });
      void f;
      console.log(`Demo data: ${members.length} members, ${orders} paid/refunded orders, ${gets} free gets, ${downloads} downloads, ${reviews} reviews.`);
      console.log(`Demo members use the password ${DEMO_PASSWORD} (e.g. ${members[0].email}).`);
    } else console.log('Demo members already exist. Skipping orders and reviews.');

    console.log('\nDone. Start the site with: npm start');
    console.log(`Admin login: ${config.admin.email}   (password from ADMIN_PASSWORD)`);
  } finally { await app.close(); }
}
main().catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });
