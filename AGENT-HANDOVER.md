# Professor UI — handover for the next agent

This archive contains the latest application source, including the same-document navigation, read-only demo, mobile fixes and motion improvements. Read `README.md`, `DEPLOYMENT.md`, and `MOTION-RESEARCH.md` before changing the relevant areas.

## Run locally

Use Node.js **22.13 or later** (Node 22 LTS is recommended). In this directory:

```sh
npm ci
cp .env.example .env
# Optional: change DEMO_ENABLED=false to DEMO_ENABLED=true in .env
npm run seed
npm start
```

Open http://localhost:3000. The example `.env` selects local SQLite and local storage, and contains **development-only example admin credentials**. Seeding creates sample assets and development demo activity. Never run seed or seed:reset against a real/live database unless the owner specifically authorizes it. Do not use example credentials in production. Avoid using environment variables inherited from production when running locally.

Run `npm test` for the Node test suite. Browser/e2e tests have separate setup. **Important:** `tests/repos.test.js` destroys the PostgreSQL public schema named by `TEST_DATABASE_URL`. Do not point this variable at a production, shared, or valuable database; leave it unset for local SQLite tests, or use a disposable isolated database. Also keep production DATABASE_URL, storage and admin settings out of your test environment.

## Security and deployment boundaries

- Live database data, stored uploads, production `.env`, private admin credentials, and provider/API secrets are intentionally **not** in this archive. The `seed/` directory contains sample assets, not a backup of the live data.
- Live production uses a separate PostgreSQL database and PostgreSQL-backed object storage; do not overwrite, reset or delete either when changing the application. Preserve existing GitHub repositories.
- Server-enforced member/admin authorization and the public demo's read-only restrictions must be preserved. External OAuth/download flows may use normal browser navigation; most same-origin pages use progressive navigation with cleanup, history and unsaved-change protection.
- Browser modules use cache-version query strings. When changing deployed browser code, update compatible versions as described in `README.md`. Motion and reduced-motion behavior are documented in `MOTION-RESEARCH.md`.
- Production payments are unconfigured and disabled (the included payment provider is a development mock). SMTP/production signup and Google OAuth are also unconfigured. Do not collect real card details or claim these integrations work until real providers are configured and tested.
- Deploy only with the owner's permission, using separately supplied credentials. `DEPLOYMENT.md` describes the existing service and deployment setup, but no credentials are included here.
