# Professor UI — Koyeb deployment

**Public site:** https://professor-ui-professorcj-673fff41.apps.mistral.run  
**Admin login:** https://professor-ui-professorcj-673fff41.apps.mistral.run/login?next=%2Fadmin  
**Koyeb app/service:** `professor-ui/web` (free instance, Washington).  
**Deployment source:** this project directory, uploaded directly to Koyeb as an archive; no existing GitHub repository was deleted or changed. Updates require a new deploy; there is no automatic GitHub redeployment configured.

## Database and file storage

- The new logical PostgreSQL database `professor_ui` has its own restricted login and is separate from the existing `koyebdb`. The previous database was not deleted.
- Both databases use the **same existing Koyeb database service**, so they share its free compute and storage allowances. The site's users, sessions, catalog, private code ZIPs, and public preview files are stored persistently in the new database, not in the Koyeb app's ephemeral local disk.
- Koyeb holds the connection string in `professor-ui-database-url` and the app's session secret in `professor-ui-session-secret`. Values are not in this source directory. The PostgreSQL connection verifies the TLS certificate.
- The free database allowance is limited and shared with the old database. Check usage in Koyeb. Configure independent backups before storing important customer data. PostgreSQL byte storage is appropriate for a small catalog; use S3/R2 for larger catalogs.
- The 15 sample assets were seeded. No fake customer orders or reviews were created in production. The first public demo visit creates one reserved, clearly labelled shared demo identity; it is excluded from the customer total on the admin overview.

## Demo access and security

On the login or signup page, choose **Explore demo account** to see the member dashboard. This is a shared, read-only preview, not a Google account: no password or personal information is required. The library displays public free items as samples rather than ownership. Demo sessions last one hour, are rate-limited, and cannot access admin, change accounts, purchase, claim, save, review or download. Exit via **Exit demo** or **Admin sign in** in the banner. Set `DEMO_ENABLED=0` and redeploy to disable the public demo; existing demo sessions will be rejected.

On 2 November 2026 a pre-existing email-verification vulnerability that could create a session for an already verified address without a valid code was fixed and deployed. Existing verified-user sessions were revoked; the administrator can sign in again with the password. Application logs do not establish whether the flaw was previously used. Review account, catalogue, payment and admin settings for unexpected changes and maintain independent backups.

## Client-side navigation

Public, member and administrator links use same-origin view transitions without a full document reload. Each view is still fetched from the server and its authorization rules remain in force. Direct links and refreshes work; downloads, external providers and unsupported responses use normal browser navigation. The asset editor warns about unsaved work. Increment the version query on **all** browser-module imports and the layout entry whenever the browser bundle changes, to avoid mixing new and cached old modules.

## Not ready for real customers yet

- **Email/registration:** no SMTP credentials were supplied. Production sign-up, email verification and password reset are disabled until real SMTP is configured. Do not rely on development email logs.
- **Payments:** the supplied app only has a mock payment provider. Paid checkout is disabled in production; no real payments are taken and no card details should be submitted. A tested real provider adapter is still required.
- **Google sign-in:** not configured; it requires a Google OAuth client and callback URL.
- **Legal text:** the original Terms, Privacy, and License text is a template and should be reviewed before launch.

The generated first administrator's login details are in `/home/user/professor-ui-access.txt`, outside this project directory. Keep that file private and change the password after logging in. The default admin email is a placeholder; set a real support email and configure SMTP before relying on email-based recovery.

## Deploy updates

The Koyeb CLI and an authorized account are required. From this project directory, authenticate separately and run:

```sh
koyeb deploy . professor-ui/web \
  --instance-type free --regions was \
  --ports 3000:http --routes /:3000 --checks 3000:tcp \
  --env NODE_ENV=production --env HOST=0.0.0.0 --env PORT=3000 \
  --env DATA_DIR=/tmp/professor-ui --env STORAGE_DRIVER=postgres \
  --env SESSION_STORE=db --env RATE_LIMIT_STORE=db --env TRUST_PROXY=1 \
  --env PAYMENT_PROVIDER=mock --env DEMO_ENABLED=1 \
  --env 'DATABASE_URL={{secret.professor-ui-database-url}}' \
  --env 'SESSION_SECRET={{secret.professor-ui-session-secret}}' \
  --archive-ignore-dir .git --archive-ignore-dir node_modules \
  --archive-ignore-dir vendor --archive-ignore-dir data
```

Do not place `.env`, access files or provider credentials in the project directory before archiving it. Store sensitive values as Koyeb Secrets instead.
