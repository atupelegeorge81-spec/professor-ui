'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const includesAll = (text, phrases) => phrases.forEach((phrase) => assert.ok(text.includes(phrase), `missing copy: ${phrase}`));
const excludesAll = (text, phrases) => phrases.forEach((phrase) => assert.ok(!text.includes(phrase), `obsolete copy remains: ${phrase}`));

test('homepage and footer describe available previews, source samples and downloads without unsupported claims', () => {
  const home = read('web/pages/home.html');
  includesAll(home, [
    'Open a live preview where available, inspect the code sample and download the source files after purchase.',
    'Browse five code categories. Each listing includes project details and a preview or cover image.',
    'Popular projects in the library.',
    'Each listing shows a sample of its source code. After purchase, download the complete project ZIP.',
    'What each project includes',
    'Try the available preview and inspect the code sample before you buy.',
    'Download a ZIP containing the source files, README and licence. The item will appear in your library after purchase.',
    'Find a starting point for your next build',
    'Create a free account and keep your projects in one library.',
    'Real source code, ready to <span class="hl">ship</span>.',
    'See the code before you buy it',
    'Click through the working project right on the page. No screenshots.',
    'Plain HTML, CSS and JavaScript or the framework named on the page. No obfuscation.',
  ]);
  excludesAll(home, [
    'Preview every project live',
    'Five shelves',
    'The most downloaded projects this month.',
    'the whole project unlocks',
    'Made for how developers work',
    'Every item is opened, run and read by us',
    'in your library for good',
    'Your next project starts with working code',
    'in under a minute',
    'Open demo account',
  ]);
  const footer = read('web/layouts/_footer.html');
  assert.ok(footer.includes('Browse portfolios, websites, dashboards and UI components. Open project previews and compare the included source files before you buy.'));
  assert.ok(!footer.includes('Source code from developers, for developers.'));
});

test('preview and auth copy follows current flags while preserving the demo component', () => {
  const boot = read('web/assets/js/lib/boot.js');
  includesAll(boot, ["'account creation'", "'paid checkout'", 'You can browse projects, open available previews and inspect code samples.']);
  excludesAll(boot, ['not active yet', 'try the read-only demo']);

  const signup = read('web/assets/js/pages/signup.js');
  includesAll(signup, [
    'Free to join. Save projects and download free items.',
    'Account creation is unavailable in preview mode. You can still browse projects and inspect available previews and code samples.',
  ]);
  excludesAll(signup, ['Buy code or grab the free items right away', 'while email delivery is being set up', 'Open demo account']);

  const auth = read('web/assets/js/lib/auth-ui.js');
  includesAll(auth, [
    'Google sign-in is unavailable right now.',
    'Inspect a project before you buy',
    'Open the live preview where available',
    'Check the source-code sample and licence',
    'Download the full project after purchase',
    'Explore demo account',
    'No password needed · read-only · not Google sign-in',
  ]);
  excludesAll(auth, ['Preview it, then own it', 'Every project has a live preview you can click through']);
});

test('Help reflects paid checkout availability and removes unsupported support and payment promises', () => {
  const help = read('web/pages/help.html');
  includesAll(help, [
    'Find answers about project previews, downloads and your account.',
    'Is paid checkout available?',
    'Paid checkout is unavailable in preview mode. You can still browse projects, open available previews and inspect source-code samples.',
    'How do free items work?',
    'You only need a confirmed account.',
    'The confirmation code did not arrive',
    'I forgot my password',
    'Include the page or order number when you contact support.',
    'Try fewer words or a different search term.',
  ]);
  excludesAll(help, [
    'a person will reply',
    'We reply within one working day',
    'then pay by card',
    'I paid but the item is not in my library',
    'Can I get a refund?',
    'Do you store my card?',
    'Refunds go back to the original card',
  ]);
  const staticPage = read('web/assets/js/pages/static.js');
  assert.ok(staticPage.includes('Email support is not available yet. Please check back later.'));
  assert.ok(!staticPage.includes('The store owner has not set a support email yet.'));
});

test('asset and Explore states use factual checkout, source-sample and empty-state language', () => {
  const asset = read('web/assets/js/pages/asset.js');
  includesAll(asset, [
    'Paid checkout unavailable',
    "You can still inspect this project's preview and code sample.",
    'Buy this project to download the full source code.',
    'Get this free project to download the full source code.',
    'lines are shown in this preview.',
    'Purchases, claiming and downloads are disabled in demo.',
  ]);
  excludesAll(asset, ['Payments coming soon', 'Checkout is not available in this preview.', 'unlock all the code', 'You are seeing the first']);

  const explore = read('web/assets/js/pages/explore.js');
  includesAll(explore, [
    'No projects found',
    'Change your search or clear a filter.',
    'No projects in this category yet',
    'Browse all projects to see what is available.',
  ]);
  excludesAll(explore, ['No items match that', 'New projects are added regularly. Check back soon.']);
});

test('member and admin subtitles identify their content while demo wording stays unchanged', () => {
  const member = read('web/assets/js/pages/member.js');
  includesAll(member, [
    'Saved projects',
    'Recently added to your library',
    'Popular projects',
    'Projects you have saved for later.',
    'Your payment history and receipts.',
    'Explore a sample member dashboard. No real purchases or changes.',
    'Sample items for exploring the dashboard. Downloads are unavailable in demo.',
    'When you buy a project, the receipt will show up here.',
    'Tap the bookmark on any card to keep it here.',
  ]);
  excludesAll(member, ['Waiting for you', 'Jump back in', 'Popular right now', 'Projects you bookmarked to look at later.', 'What you have paid and how.']);

  const admin = read('web/assets/js/pages/admin.js');
  includesAll(admin, [
    'Sales, downloads and recent activity.',
    'All catalogue items, including drafts.',
    'Review customer feedback and manage published reviews.',
    'Every payment attempt, newest first.',
    'No assets match',
    'Try clearing the filters.',
    'Add your first asset to start selling.',
  ]);
  excludesAll(admin, ['How the store is doing.', 'Everything in the catalogue, drafts included.', 'Hide or remove anything that does not belong.']);
});

test('category and licence descriptions use precise wording without adding a team-contact promise', () => {
  const catalog = read('server/services/catalog.js');
  includesAll(catalog, [
    'Personal sites that show your work.',
    'Landing pages and full sites.',
    'Admin panels, charts and data screens.',
    'Cards, forms and navigation components.',
    'Buttons, hover effects and CSS animations.',
  ]);
  excludesAll(catalog, ['Cards, forms, navs and more.', 'Small effects that feel good.']);

  const licence = read('web/pages/license.html');
  includesAll(licence, [
    'Each item lists its licence. The licence explains how you may use, modify and share the code.',
    'The MIT licence allows commercial use, modification and redistribution. Include the original copyright and licence notice.',
    'Each person who uses the code needs their own licence.',
  ]);
  excludesAll(licence, ['the question is how far that goes', 'do what you want', 'team of five', 'ask us for a team license', 'Contact the store before buying']);

  const terms = read('web/pages/terms.html');
  assert.ok(terms.includes('Short version: be honest, respect the license, and we will do the same.'), 'Terms wording is reserved for separate legal review');
});

test('sample previews use concrete copy and label example metrics without changing section 9.5 samples', () => {
  const launchpad = read('seed/assets/launchpad-landing/index.html');
  includesAll(launchpad, [
    'Deploy and track your product <em>from one dashboard</em>.',
    'Deploy from GitHub, review traffic and collect customer feedback in one dashboard.',
    'Backups and role-based access',
    'Integrations',
    'Global edge caching',
    'Example metrics',
  ]);
  excludesAll(launchpad, ['Ship your product', 'Safe by default', 'Plays well', 'Fast everywhere']);
  assert.ok(read('seed/assets/launchpad-landing/style.css').includes('.sample-label'));

  assert.ok(read('seed/assets/aurora-folio/index.html').includes('Full-stack developer in Dar es Salaam. Recent projects include a payments dashboard, a learning portal and a travel map.'));
  assert.ok(read('seed/assets/magnetic-cursor/index.html').includes('Move your pointer over each button to see the magnetic hover effect.'));
  assert.ok(read('seed/assets/devtool-docs/index.html').includes('Install Pulse in a Node.js project and follow the setup example.'));
  assert.ok(read('seed/assets/auth-forms/index.html').includes('Done. This is a demo, nothing was sent.'));
  assert.ok(read('seed/assets/scroll-reveal/index.html').includes('Elements appear as they enter the screen.'));
});
