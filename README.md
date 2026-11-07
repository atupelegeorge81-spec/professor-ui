# Professor UI

A dark marketplace where developers buy and download real source code: portfolios, websites, dashboards, UI components, buttons and animations. Every asset card runs a live preview. Buyers get a private download after paying; the code itself never ships to the browser before that.

The backend uses Node's built-in modules, plus the `pg` package for PostgreSQL. SQLite remains available for local development. Playwright is used only for browser tests and screenshots.

## Run it

Needs **Node 22.13 or newer**.

```bash
cd professor-ui
cp .env.example .env        # then edit it
npm run seed                # creates the database, the admin account and demo assets
npm start                   # http://localhost:3000
```

Sign in as the admin with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env` (defaults: `admin@professor-ui.local` / `ChangeMe-Admin-123`). **Change that password before going live.**

In development, verification and reset emails are not sent. The 6-digit codes print in the console and appear at `/dev/mailbox`. That page is switched off when `NODE_ENV=production`.

Useful commands:

| Command | What it does |
|---|---|
| `npm run dev` | Start with auto-restart on file changes |
| `npm run migrate` | Apply database migrations (also runs on start) |
| `npm run seed:reset` | Wipe the demo data and reseed |
| `npm test` | Backend and security regression tests |
| `npm run test:e2e` | Browser flow tests with Playwright (8 flows) |
| `node scripts/audit.js` | Design and quality audit of every page (wording, type sizes, labels, links, console errors) |
| `python3 scripts/check-visual.py --widths 390,1440` | Contrast, glow, tint and overflow checker, writes `reports/check-visual.md` |
| `node scripts/shots.js` | Screenshots of every page at 390, 768 and 1440 into `screenshots/` |

## What I need to connect

Nothing is needed to try it locally. To go live, these are the pieces you must supply. Each one is a line in `.env`, and `/api/health` (also **Admin → Settings → System status**) tells you whether it worked.

| Piece | Variables | Where to get it | How to check |
|---|---|---|---|
| Session secret | `SESSION_SECRET` | Run `openssl rand -hex 32`. **Required in production**; the server refuses to start without it. | The server starts |
| Public address | `APP_URL` | Your real https address, e.g. `https://professorui.com` | Links in emails point to it |
| First admin | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your own email and a strong password | You can sign in at `/login` and open `/admin` |
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Any SMTP provider (Brevo, Mailgun, Resend SMTP, Zoho, Gmail app password) | `/api/health` shows `email.driver: "smtp"`; then sign up with a real address and receive the code |
| Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud Console → APIs & Services → Credentials → OAuth client (Web). Add redirect URI `${APP_URL}/api/auth/google/callback` | `/api/health` shows `google.configured: true` and the "Continue with Google" button appears |
| Database | `DATABASE_URL` | Default `sqlite:./data/professor-ui.db` works. For PostgreSQL use `postgres://user:pass@host:5432/db` and install the included dependencies with `npm install` | `/api/health` shows `database.driver` |
| File storage | `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | Cloudflare R2, AWS S3, Supabase Storage or MinIO | `/api/health` shows `storage.driver: "s3"` and `ok: true` |
| Real payments | `PAYMENT_PROVIDER`, `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET` | Your payment provider's dashboard | See the note below |
| Support email | Not in `.env`. Set it in **Admin → Settings** | Your own address | The Help page "Email support" button becomes active |
| Store name and currency | `STORE_NAME`, `CURRENCY`, `CURRENCY_MINOR_UNITS` | Your choice (default `TZS`, 0 decimals) | Prices show in the right currency |

Other optional keys: `PORT`, `HOST`, `DATA_DIR`, `MAX_UPLOAD_MB` (60), `MAX_CODE_ZIP_MB` (50), `SESSION_STORE` (`db` or `memory`), `RATE_LIMIT_STORE`, `RATE_LIMIT_SCALE`, `TRUST_PROXY=1` (set this behind nginx or Cloudflare so rate limits see the real visitor IP).

### In-site navigation

The public, member and admin pages use progressive same-origin navigation. A normal server-rendered page is still available at every URL and the server checks permissions on every page request; JavaScript enhances links and GET search forms to switch views without a full document reload. Back/forward, direct links, refreshes, downloads and external authentication continue to use their normal browser semantics. If a navigation request fails, the current view stays open and displays a retry notice. The admin asset editor warns before discarding unsaved changes.

Page scripts export `mount(scope)` and should query within `scope.root`, use `api.withScope(scope)`, and register timers, window listeners and observers for cleanup on `scope.signal`/`scope.onCleanup`. Keep every browser JavaScript import and layout entry on the same cache-version query (`?v=...`); increment it when deploying browser code, because production assets are cached. `tests/soft-navigation.test.js` checks the layout, module mappings, cache versions and syntax.

### Read-only public demo

Set `DEMO_ENABLED=1` to show **Explore demo account** on the login and signup pages. It is a shared member-only preview, not Google OAuth. Its one-hour sessions are rate-limited and cannot access admin, purchase, download or change data. The sample library is public catalogue metadata, not real entitlements. Setting `DEMO_ENABLED=0` disables demo access and invalidates existing demo sessions. Normal seeded demo users are separate from the public read-only identity.

### Payments: read this

Only the **mock** provider ships, and paid checkout is disabled when `NODE_ENV=production` until a real adapter is added. In development, it is real enough to test every flow: any valid (Luhn-correct) card number such as `4242 4242 4242 4242` succeeds, and `4000 0000 0000 0002` is declined, and the webhook is signed and idempotent. But **no real money moves**. Going live means writing one adapter file in `server/payments/` that implements the four functions documented at the top of `server/payments/index.js` (`createCheckout`, `charge`, `verifyWebhook`, `refund`) for the provider you pick, then setting `PAYMENT_PROVIDER` to its name. For Tanzania that is likely Selcom, Pesapal, Flutterwave or Stripe, depending on what you can open an account with. I did not write a real adapter because I had no account or API keys to test against, and an untested payment integration is worse than none.

### Switching database or storage

- **PostgreSQL:** install the package dependencies with `npm install`, set `DATABASE_URL=postgres://…`, and run `npm run migrate`. The same repositories and migrations are used. Set `STORAGE_DRIVER=postgres` to store private ZIPs and public preview files in the same isolated PostgreSQL database; for larger catalogs use S3-compatible object storage.
- **S3-compatible storage:** set `STORAGE_DRIVER=s3` and the `S3_*` keys. Code zips stay in `private/…` and are only reachable through short-lived signed links after the purchase check. Previews and covers live in `public/…`.

Existing files are not moved automatically when you switch storage. Copy `data/storage/private` and `data/storage/public` into the bucket with the same keys.

## Honest security notes

- Passwords are hashed with **scrypt**. Email codes are stored only as HMAC hashes, expire, and are limited in attempts. Sessions use an HttpOnly cookie, state-changing requests need a CSRF token, and login, signup, code and reset endpoints are rate limited.
- The Content Security Policy is `script-src 'self'`. Live previews run in a **sandboxed iframe** with no access to the site's cookies or storage.
- Source code downloads need a signed-in owner (401 without a session, 403 without a purchase). The on-page code viewer only shows a short snippet with a watermark.
- **Screenshots cannot be blocked.** Anyone can photograph or record what is on their screen, including the preview and the snippet. The snippet limit and watermark discourage copying; they do not prevent it. The real protection is that the full code is only delivered to people who paid.
- A buyer can of course share the zip they paid for. The licence says they should not, but nothing technical stops it.
- The PostgreSQL repository suite and PostgreSQL-backed file storage were exercised against the isolated Koyeb database. The S3 client has only been tested against a local fake, not a real R2 or AWS bucket. Back up database and file data before accepting production traffic.
- `node:sqlite` is marked experimental by Node. It worked throughout testing, but back up `data/` regularly.
- The Terms, Privacy and Licence pages are **template wording** written for a generic code marketplace. They are not legal advice. Have a lawyer review them for Tanzania before you launch.

## Project layout

```
server/        HTTP server, routes, services, repositories, db (sqlite/postgres), mail (own SMTP client), storage (local/S3), payments
web/           pages/ (HTML with front matter), layouts/, assets/ (css, js, img)
seed/          admin account and demo assets with real working previews
tests/         backend tests          e2e/   Playwright flow tests
scripts/       serve-dev, shots, check-visual, audit
reports/       check-visual.md, audit.json
screenshots/   every page at 390, 768 and 1440
```

`REPORT.md` and `design-research.md` are the earlier competitor research (screenshots of other marketplaces) used to decide the layout. `FINAL-REPORT.md` is the delivery report for this build.

## Design: Liquid Glass skin (emerald and gold)

Near-black green canvas with soft emerald, gold and copper light pools, translucent glass cards (blur, bright top edge, diagonal sheen), a floating glass pill header, gold primary buttons, glass secondary buttons, lighter-glass active tabs, and emerald for charts and success. Headings use Bricolage Grotesque, body text DM Sans (both SIL OFL, files and licence notes in `web/assets/fonts/`).

It changes colours, surfaces and depth only: no page markup structure, layout logic or JavaScript behaviour.

- `web/assets/css/tokens.css`: all colours, fonts and radii. Change the accent here first (`--accent`, `--accent-2`, `--grad`, `--on-accent`).
- `web/assets/css/glass.css`: the skin (background, glass surfaces, buttons, tabs, forms, dashboard, charts, fallbacks). Loaded after `motion.css`.
- `web/assets/css/touch.css`: press feedback, tuned to the same palette.
- Fallbacks: browsers without `backdrop-filter` and users with reduced transparency get solid dark surfaces; print is plain.
- Seed demo previews (the little live previews inside demo assets) keep their own colours. They are content, not UI.
- When deploying, bump the `?v=` cache versions on the CSS links in `web/layouts/_head.html` and the JS version in the layouts.
- To roll back to the old flat look, remove the `glass.css` link from `_head.html` and restore the old `tokens.css`.

Note: `scripts/check-visual.py` was written for the earlier pure-black rules and will report false failures on this skin. `scripts/audit.js` (wording, type sizes, labels, links, console errors) still applies and passes.

## Prof, the mascot (gold ball with two pill eyes)

The old graduation-cap robot and cap logo are gone. One drawing, `web/assets/js/lib/mascot.js`, is used for the big mascots, the header and footer logo (static markup in `web/layouts/`) and `web/assets/img/favicon.svg`. The eyes are separate shapes, so the face changes by setting `data-e="..."` on the `<svg class="mascot">`.

- `web/assets/css/mascot.css`: every emotion and its animation.
- `web/assets/js/lib/mascot-life.js`: the behaviour (blink, glance, follow the pointer or finger, sleep after 40 s, giggle when touched, react to site events). Only mascots on screen animate. Reduced-motion users see the right face with no movement.
- 24 emotions: neutral, joy, sad, angry, surprised, sleepy, bored, squint, wink-l, wink-r, look-l, look-r, look-u, look-d, and the extras shy, love, sparkle, no, yes, tickle, think, confused, dizzy, sleep. Old moods still work (`happy` is neutral, `oh` is surprised).
- Reactions already wired: password field focus = shy; save a card = love (unsave = sad); refused login/code/payment = shake "no"; accepted sign-in step = nod "yes"; slow page change = thinking; payment success = sparkle; "no items match" = confused; load error = dizzy; 404 = sad with a ground shadow; 40 s of no activity = sleep; tap the mascot = giggle.
- From any code: `window.dispatchEvent(new CustomEvent('prof:mood', { detail: { mood: 'love', ms: 1800 } }))`.
- To change the ball colour edit the gradient stops in `mascot.js` and `web/assets/img/favicon.svg`; eye colour is `--m-eye` in `mascot.css`.

## Themes: dark (default) and light ("Pearl Glass")

A round icon button in the header pill, just left of the account icon (and left of Log in / Sign up when signed out), switches the theme. It shows a sun in dark and a moon in light; tapping it spins, and the page changes with a circular reveal from the button (browsers without View Transitions and people who prefer reduced motion get an instant change). The choice is saved in the browser (`localStorage` key `pui-theme`); with nothing saved the site starts dark.

- `web/assets/js/theme.js`: loaded in `<head>` without `defer` so the saved theme is applied before the first paint (no dark flash). Also updates the `theme-color` meta and the button label.
- `web/assets/css/theme.css`: the button, small-phone header sizing, and the light theme. Light = `html[data-theme="light"]`: a pearl-white canvas with soft gold, mint and peach light pools, frosted white glass cards, gold buttons, dark text. Dark rules live in `tokens.css` / `glass.css` and are not touched.
- To start in light for everyone, change `paint(saved() || 'dark')` in `theme.js` to `'light'`. To follow the phone's setting instead, use `matchMedia('(prefers-color-scheme: light)')` there.
- The code viewer stays dark in both themes on purpose. Live previews are the sellers' own designs and keep their own colours.
- When deploying, the `?v=` on `theme.js` and `theme.css` in `web/layouts/_head.html` is what makes browsers fetch changes.

## Touch and press feedback

Every touchable control gives feedback when pressed: buttons and icon buttons shrink slightly and spring back, a soft glow grows from the finger, chips, tabs and menu rows react, cards press down with a glow in the item's own colour, and switches squish. The browser's square tap highlight is switched off. The pieces are `web/assets/css/touch.css` (look) and `web/assets/js/touch.js` (marks the pressed element so even very fast taps show, and enables `:active` on iOS). Hover lifts are disabled on touch screens so nothing stays stuck after a tap. Reduced-motion users get a colour change only. `node scripts/touch-check.js` tests this on an emulated phone (label centring, press state, tap highlight, release).

## Uploading: one ZIP, found by role

Admin → **Add an asset**: drop one ZIP, choose a price (or Free) and press *Upload and check*. `server/services/pack.js` reads the pack and finds
things by **role, not by fixed names**:

| Found | How | What happens |
|---|---|---|
| Demo | `pack.json` → a `demo/ preview/ live/ showcase/` folder → `index.html` at the top → `dist/ build/ public/ docs/ ...index.html` → shallowest `index.html` | Runs in the sandboxed preview. A demo-only folder is **not** in the customer download. |
| License | `LICENSE`, `LICENCE`, `COPYING` | Listed in the checks. |
| Cover | `cover.* showcase.* poster.* thumbnail.*` (png, jpg, webp, mp4, webm) at the top of the pack or demo folder | Used as the card cover. |
| Code | everything else (minus `node_modules`, `.git`, junk) | Rebuilt as a fresh ZIP: the customer download, with no demo. |

An optional `pack.json` at the top overrides any guess: `{ "demo": "site/pages/home/", "cover": "media/loop.mp4", "exclude": ["notes/"], "title": "...", "summary": "...", "tags": [], "techStack": [], "category": "websites" }`.
Title, summary, description, tags, tech stack and category are filled from `pack.json`, `package.json`, the README and the demo page.

**Cover.** Every item needs one before it can be published. If the pack has none, `server/services/cover.js` makes it **once, at upload time**: Chromium
(driven over DevTools with Node's built-in WebSocket) records about 6 seconds of the demo, scrolling it if it is tall, and ffmpeg makes a muted 640×400 MP4
(target ≤ 1.2 MB) plus a poster picture. Visitors never trigger this. It needs Chromium and ffmpeg on the server (`CHROMIUM_PATH`, `FFMPEG_PATH`, or on `PATH`;
`COVER_AUTO=0` switches it off). When they are missing the admin sees that, and puts `cover.png` / `cover.mp4` in the pack instead. Nothing else breaks.

**On the cards** (`web/assets/js/lib/preview.js`): a poster picture first; the video loads when the card is near the screen, plays only while it is visible, is
unloaded when far away, and at most 3 play at once. Data Saver and reduced motion get the poster only. The item page still runs the real demo in phone,
tablet and desktop frames. Cover videos are served with HTTP Range support (iPhone needs it).

**Admin is the store owner.** Help, My library, Purchases, Saved and Dashboard are not shown to the admin (those pages redirect to `/admin`). Explore shows the admin
every item, drafts included, with an **Edit** button instead of Save/price.
