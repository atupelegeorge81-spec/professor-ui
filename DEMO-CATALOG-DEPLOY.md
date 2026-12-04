# Live demo catalog — deploy notes

## What this branch changes

The marketplace catalog is rebuilt around the 3,801 ready components produced by
the UI live-kit pipeline. Every listing keeps the existing site shell (auth,
library, admin, settings) but replaces the old sample item with:

- a free, published catalog row with the component type, author and live-test status;
- the self-playing live HTML preview at `/p/<assetId>/v1/index.html`;
- a code ZIP (`index.html` original source + README) under `private/code/...`;
- the existing desktop / tablet / mobile live-preview switcher on the item page,
  with a test-status chip next to the title; cards lazy-mount the live iframe.

### Files added

| Path | Purpose |
|---|---|
| `seed/demos/manifest.csv` | 3,801 rows: slug, type, author, tags, license, test status, reason, size |
| `seed/demos/demo/<slug>.html` | Self-playing preview (player inlined, no external assets) |
| `seed/demos/source/<slug>.html` | Original component source for the code ZIP |
| `server/services/demosImport.js` | Idempotent importer (rows + preview/code files) |
| `seed/import-demos.js` | Manual CLI: `npm run seed:demos [--reset] [--limit N] [--force]` |

### Files changed

| Path | Change |
|---|---|
| `server/index.js` | Background, non-fatal import on first boot; idempotent via settings key `demos.imported.v2`; `reset` archives every non-manifest published listing |
| `package.json` | `seed:demos` script |
| `web/assets/js/lib/preview.js` | Iframe sandbox adds `allow-forms` (inputs, toggles, checkboxes) |
| `web/assets/js/pages/asset.js` | Test-status chip in the preview stage bar; cache version bumped |
| `web/**` cache query | `20261128-video2` → `20261204-demos` so old browser bundles are not reused |

## Data rules

- Old sample listings are archived (`status='archived'`) on the first production
  boot (the background import runs with `reset: true`); `--reset` repeats the
  archive step manually. Rows, accounts, orders, reviews and entitlements are
  never deleted.
- Listings created here use `is_free = 1`, `is_demo = 0`, `status = 'published'`.
- Category mapping: buttons/loaders/toggles/tooltips → `buttons-animations`;
  cards/inputs/checkboxes/other → `ui-components`.
- Reruns skip existing slugs; `--force` refreshes preview/code uploads; the
  settings marker prevents re-import after a successful boot.

## Deploy (GitHub → Koyeb)

Repository: `atupelegeorge81-spec/professor-ui` (renamed from
`Professor-xmd-company/professor-ui`; the old URL redirects). Workflow
`.github/workflows/deploy-koyeb.yml` runs on every push to `main`:

1. `npm ci`
2. `npm test` (backend regression tests must stay green)
3. Install Koyeb CLI and `koyeb deploy` using the stored `KOYEB_API_TOKEN` secret
   (already present in the repository).

No manual environment change is required for the catalog: the first production
boot imports the manifest in the background; the site stays reachable while
rows appear. Storage uses the production Postgres driver (`STORAGE_DRIVER=postgres`).

### Token hygiene

The personal access token used for the push is not written into any committed
file. After the deployment is verified, revoke/rotate it in GitHub → Settings →
Developer settings → Fine-grained tokens.

## Rollback

Revert the deployment commit; archived sample rows can be republished from the
admin area. Remove the `demos.imported.v2` setting (Admin → Settings, or SQL
`DELETE FROM settings WHERE key='demos.imported.v2';`) to force a reimport after
a future schema change.

## Local verification

```bash
npm ci
node seed/import-demos.js --limit 20   # smoke test
node seed/import-demos.js             # full local import
npm start                             # http://localhost:3000
node scripts/shots.js --widths 390,768,1440
```

Expected: published rows across `buttons-animations` and `ui-components`;
`/p/<id>/v1/index.html` returns 200 `text/html`; the item page switches between
Desktop (1280), Tablet (820) and Mobile (390) and the cursor loop runs inside
the sandboxed iframe.
