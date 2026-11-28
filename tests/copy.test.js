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
    'Open a live preview where available, inspect the code sample and download the source files with a free account.',
    'Browse five code categories. Each listing includes project details and a preview or cover image.',
    'Popular projects in the library.',
    'Each listing shows a sample of its source code. Download the complete project ZIP with a free account.',
    'What each project includes',
    'Try the available preview and inspect the code sample before you download.',
    'Download a ZIP containing the source files, README and licence. The item appears in your library right away.',
    'Find a starting point for your next build',
    'Create a free account and keep your projects in one library.',
    'Real source code, ready to <span class="hl">ship</span>.',
    'Readable source files',
    'Licence options',
    'See the code before you download it',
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
  assert.ok(footer.includes('Browse portfolios, websites, dashboards and UI components. Open project previews and compare the included source files before you download.'));
  assert.ok(!footer.includes('Source code from developers, for developers.'));
  assert.ok(footer.includes('href="/license">Licence</a>'));
  const homeScript = read('web/assets/js/pages/home.js');
  includesAll(homeScript, ['Free projects', 'Items in libraries']);
  excludesAll(homeScript, ['Free to start', 'Copies owned']);
});

test('preview and auth copy follows current flags while preserving the demo component', () => {
  const boot = read('web/assets/js/lib/boot.js');
  includesAll(boot, ['account creation is unavailable', 'You can browse projects, open available previews and inspect code samples.']);
  // Paid items are switched off: the banner must never mention a checkout.
  assert.ok(!boot.includes('paid checkout'), 'the preview banner does not mention paid checkout');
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
    'Inspect a project before you download',
    'Open the live preview where available',
    'Check the source-code sample and licence',
    'Download the full project once you sign in',
    'Explore demo account',
    'No password needed · read-only · not Google sign-in',
  ]);
  excludesAll(auth, ['Preview it, then own it', 'Every project has a live preview you can click through']);
});

test('Help reflects paid checkout, demo and mock-payment behavior with a configurable support contact', () => {
  const help = read('web/pages/help.html');
  includesAll(help, [
    'Browse projects, check what each item includes, and access source files from your library.',
    'What is the read-only demo?',
    'Demo access may expire after one hour.',
    'How do I claim a free item?',
    'sign in and verify your email',
    'I did not receive the verification email. What should I do?',
    'I forgot my password. How do I reset it?',
    'Include the item name and explain what happened.',
  ]);
  excludesAll(help, [
    'a person will reply',
    'We reply within one working day',
    'I paid but the item is not in my library',
    'Can I get a refund?',
    'Can I buy paid projects right now?',          // paid items are switched off, so this FAQ is gone
    'Where can I check an order?',
  ]);
  const staticPage = read('web/assets/js/pages/static.js');
  includesAll(staticPage, [
    "mail.removeAttribute('aria-disabled')",
    "mail.classList.add('btn-primary')",
    'note.textContent = cfg.supportEmail',
    'Email support is not available yet. Please check back later.',
  ]);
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
    'One-time payment.',
    '>Review <span class="small muted">(optional)</span>',
    'What did you use it for?',
    "toast('Review saved')",
    "toast('Downloading')",
    '} licence: ${esc(D.license',
  ]);
  excludesAll(asset, ['Payments coming soon', 'Checkout is not available in this preview.', 'unlock all the code', 'You are seeing the first', 'One payment. No subscription.', 'Thanks, your review is saved', 'Your download is starting']);

  const explore = read('web/assets/js/pages/explore.js');
  includesAll(explore, [
    'No projects found',
    'Change your search or clear a filter.',
    'No projects in this category yet',
    'Browse all projects to see what is available.',
  ]);
  excludesAll(explore, ['No items match that', 'New projects are added regularly. Check back soon.']);
  assert.ok(read('web/pages/explore.html').includes('Search the catalogue by name, tag or technology.'));
  assert.ok(read('web/layouts/_header.html').includes('href="/c/ui-components">UI components</a>'));
});

test('member and admin subtitles identify their content while demo wording stays unchanged', () => {
  const member = read('web/assets/js/pages/member.js');
  includesAll(member, [
    'Saved projects',
    'Recently added to your library',
    'Popular projects',
    'Projects you have saved for later.',
    'Your payment history and receipts.',
    'Explore a sample member dashboard. Nothing can be changed here.',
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

  includesAll(licence, ['title: Licences', 'Licences in plain words', 'The licence covers']);
  excludesAll(licence, ['title: Licenses', 'Licenses in plain words']);

  const terms = read('web/pages/terms.html');
  includesAll(terms, [
    'Terms of Use',
    'atupelegeorge81@gmail.com',
    '[FULL LEGAL NAME OF THE OPERATOR]',
    'All items on the Site are free. Nothing is charged and no card details are ever requested.',
    'Draft for review · Updated 4 November 2026 · Not ready to publish until the bracketed details below are completed',
  ]);
  excludesAll(terms, ['[OFFICIAL SUPPORT EMAIL]', 'Short version: be honest, respect the license']);

  const privacy = read('web/pages/privacy.html');
  includesAll(privacy, [
    'Privacy Policy',
    'atupelegeorge81@gmail.com',
    'Firebase Authentication or Google',
    'password hash rather than a readable password',
    'Draft for review · Updated 4 November 2026 · Do not publish until the bracketed details are completed',
  ]);
  excludesAll(privacy, ['[PRIVACY CONTACT EMAIL]', 'mock payment adapter for development and testing', 'Payment information and current payment status', 'Order records:']);
});

test('concise auth, checkout and success copy does not introduce unsupported payment promises', () => {
  includesAll(read('web/assets/js/pages/login.js'), ["title: 'Log in', sub: ''"]);
  includesAll(read('web/pages/signup.html'), ['<div class="hint">At least 8 characters.</div>']);
  includesAll(read('web/assets/js/pages/reset-password.js'), ["title: 'Reset password', sub: 'Choose a new password.'"]);
  includesAll(read('web/assets/js/pages/verify-email.js'), ['Session expired. Sign up or log in again.']);

  const checkout = read('web/assets/js/pages/checkout.js');
  includesAll(checkout, [
    'Download again from your library',
    'Receipt available in Purchases',
    'Test card details are validated by the test checkout. Do not use a real card.',
    '<dt>Licence</dt>',
  ]);
  excludesAll(checkout, ['Lifetime access in your library', 'Full refund if the code does not match the preview']);
  const success = read('web/assets/js/pages/success.js');
  includesAll(success, ["'Payment received.'", 'Receipt saved in Purchases. Your code is in My library.', "toast('Downloading')"]);
  excludesAll(success, ['Payment received. It is yours.', 'Your download is starting']);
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

  const aurora = read('seed/assets/aurora-folio/index.html');
  includesAll(aurora, [
    'Full-stack developer in Dar es Salaam. Recent projects include a payments dashboard, a learning portal and a travel map.',
    'Sample portfolio',
    '<h1>Nia Kimaro builds web apps.</h1>',
    'A classroom tool for lessons and assignments.',
  ]);
  excludesAll(aurora, ['Open for freelance work', 'builds fast, friendly web apps', 'teachers actually like']);

  const magnetic = read('seed/assets/magnetic-cursor/index.html');
  includesAll(magnetic, ['Move your pointer over each button to see the magnetic hover effect.', '<h1>Magnetic buttons</h1>']);
  excludesAll(magnetic, ['<h1>Move closer.</h1>']);
  assert.ok(read('seed/assets/devtool-docs/index.html').includes('Install Pulse in a Node.js project and follow the setup example.'));
  assert.ok(read('seed/assets/auth-forms/index.html').includes('Done. This is a demo, nothing was sent.'));

  const scroll = read('seed/assets/scroll-reveal/index.html');
  includesAll(scroll, ['Elements appear as they enter the screen.', 'data-count="12400"', 'data-count="320"', '% happy']);
  includesAll(read('seed/assets/pricing-toggle/index.html'), ['<h1>Pricing plans</h1>', 'Compare monthly and yearly billing.']);
  const terminal = read('seed/assets/terminal-folio/script.js');
  includesAll(terminal, ['Currently: building a payments dashboard.', 'sample contact information']);
  excludesAll(terminal, ['making payments feel simple', 'replies within a day']);
});

test('signup consent links to Terms and Privacy are visibly styled as links', () => {
  const signup = read('web/pages/signup.html');
  includesAll(signup, [
    '<a class="legal-link" href="/terms" target="_blank" rel="noopener">Terms of use</a>',
    '<a class="legal-link" href="/privacy" target="_blank" rel="noopener">Privacy policy</a>',
  ]);
  const head = read('web/layouts/_head.html');
  includesAll(head, ['/assets/css/pages.css?v=20261128-catalog']);
  const pages = read('web/assets/css/pages.css');
  includesAll(pages, [
    '.check .legal-link, a.legal-link { color: var(--accent); font-weight: 600; text-decoration: underline;',
    '.check .legal-link:hover, a.legal-link:hover { color: var(--text); text-decoration-color: var(--accent); }',
    '.check .legal-link:focus-visible, a.legal-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }',
  ]);
});

test('asset cards show a plain rating and a downloads count instead of bracketed reviews and members', () => {
  const cards = read('web/assets/js/lib/cards.js');
  includesAll(cards, ["${stars(a.ratingAvg)}", "${compact(a.downloads || 0)} ${(a.downloads || 0) === 1 ? 'download' : 'downloads'}"]);
  excludesAll(cards, ['stars(a.ratingAvg, a.ratingCount)', 'members', "'member'"]);
  const ui = read('web/assets/js/lib/ui.js');
  includesAll(ui, ['export const stars = (avg, count)']);
});

test('footer no longer states the currency, and the light theme renders the code viewer on a light surface', () => {
  const footer = read('web/layouts/_footer.html');
  excludesAll(footer, ['Prices in Tanzanian shillings (TZS).']);
  includesAll(footer, ['All rights reserved.']);

  const theme = read('web/assets/css/theme.css');
  includesAll(theme, [
    '[data-theme="light"] .viewer { background-color: #fff;',
    '[data-theme="light"] .viewer .files { background-color: #f6f2e8;',
    '[data-theme="light"] .viewer .files button[aria-current="true"] { background-color: rgba(214, 150, 40, 0.18);',
    '[data-theme="light"] .viewer pre { color: #241f14; }',
    '[data-theme="light"] .viewer .wm span { color: rgba(70, 55, 20, 0.09); }',
  ]);
  excludesAll(theme, ['the code viewer stays dark', '[data-theme="light"] .viewer { background-color: rgba(18, 24, 21, 0.94); }']);
});

test('cards never mark an item as owned, and the item Save button turns gold once saved', () => {
  const cards = read('web/assets/js/lib/cards.js');
  // The only pill allowed on a card is the admin Draft/Live badge; items are never marked as owned.
  excludesAll(cards, ['Owned', 'owned']);
  includesAll(cards, ["${admin ? `<span class=\"pill ${a.status === 'draft' ? 'pill-warn' : 'pill-good'}\">${a.status === 'draft' ? 'Draft' : 'Live'}</span>` : price}</div>"]);

  const components = read('web/assets/css/components.css');
  includesAll(components, [
    '.buy [data-act="save"][aria-pressed="true"] { color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }',
    '.buy [data-act="save"][aria-pressed="true"] svg { color: var(--accent); fill: color-mix(in srgb, var(--accent) 22%, transparent); }',
  ]);
  excludesAll(components, ['.buy [data-act="save"][aria-pressed="true"] { background-color: #e2ad4c;']);
});

test('the mobile menu starts exactly below the floating header pill, with no gap that shows page content', () => {
  const glass = read('web/assets/css/glass.css');
  includesAll(glass, ['.mobile-nav { top: calc(10px + 62px); }', '.site-header { top: 10px; height: 62px;']);
  includesAll(glass, ['background: rgba(6, 8, 7, 0.98); -webkit-backdrop-filter: blur(24px)']);
  includesAll(read('web/assets/css/theme.css'), ['[data-theme="light"] .mobile-nav { background: rgba(250, 247, 240, 0.98); }']);
});

test('the mobile menu measures the real header bottom so no page strip shows under it', () => {
  const boot = read('web/assets/js/lib/boot.js');
  includesAll(boot, [
    "const pill = document.querySelector('.site-header .bar') || head;",
    'const bottom = Math.round(pill.getBoundingClientRect().bottom);',
    'm.style.top = `${bottom}px`;',
  ]);
});
