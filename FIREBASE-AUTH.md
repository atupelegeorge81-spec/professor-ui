# Firebase Authentication

Professor UI uses Firebase Authentication for new email/password accounts, verification emails, password-reset emails and Google Sign-In. The existing Professor UI PostgreSQL/SQLite user record, roles, purchases, entitlements and backend cookie session remain authoritative.

## Required production setup

1. In Firebase Console, open **Authentication → Settings → Authorized domains**.
2. Add every hostname used to open the website, including:
   - `professor-ui-professorcj-673fff41.apps.mistral.run`
   - any custom production/preview domain added later
   - `localhost` for local development (normally present already)
3. Confirm **Email/Password** and **Google** providers are enabled in **Authentication → Sign-in method**.
4. Set the public Firebase web values from `.env.example` in the Koyeb service environment:
   - `FIREBASE_API_KEY`
   - `FIREBASE_AUTH_DOMAIN`
   - `FIREBASE_PROJECT_ID`
   - `FIREBASE_STORAGE_BUCKET`
   - `FIREBASE_MESSAGING_SENDER_ID`
   - `FIREBASE_APP_ID`

The web API key is public browser configuration, not an admin credential. No Firebase service-account private key is required.

## How authentication works

- The browser uses the local Firebase Auth bundle for email/password and Google.
- Google Sign-In uses `signInWithPopup()` on desktop and mobile and the same-origin auth proxy below. Login and signup responses use COOP `unsafe-none` so the opener reference stays usable; other pages retain `same-origin-allow-popups`.
- A Firebase auth-state race completes the exchange if the browser delivers the signed-in user but leaves the popup promise hanging. For Firebase issue `#10407`, a popup-cancellation rejection gets an additional five-second auth-state grace period because slow mobile credential exchange can finish after the rejection.
- Logout awaits Firebase `signOut()` and then performs full page navigation, resetting the popup/gapi runtime. The retired redirect-result and session-pending recovery no longer runs on login/signup, so it cannot compete with a new popup.
- The browser sends a short-lived Firebase ID token to `POST /api/auth/firebase` over the same origin with the existing CSRF protection.
- The backend verifies RS256 signature, expiry, audience and issuer against Google's Firebase certificates before creating a Professor UI session.
- Migration `003_firebase_auth` adds a unique nullable `firebase_uid` to the existing users table. It runs automatically at application startup.
- Existing accounts are linked only with a verified token. An unverified token cannot claim an existing email or create a backend session.
- Roles and password hashes are never overwritten during Firebase/Google linking. Verified Google users are not asked to verify the same email again.
- Legacy email/password login remains available for accounts created before Firebase.

## Google sign-in says "cancelled" and no account is created

Symptom: the Google window opens, you pick an account, press **Continue**, the window closes and the login page shows "Google sign-in was cancelled" (Firebase error `auth/popup-closed-by-user`). Nothing reaches `/api/auth/firebase`, so no account or session is created.

Cause: `FIREBASE_AUTH_DOMAIN` was `<project>.firebaseapp.com` while the website runs on another domain. The Google popup hands its result back through a hidden iframe and a handler page on `authDomain`. Chrome (especially on Android), Safari and Firefox partition or block the storage those pages share with the website, so the result never arrives and Firebase assumes the user closed the window. Email/password is not affected, which is why verification emails work.

Fix (Firebase's documented option for sites hosted outside Firebase): serve those helper pages from the website's own domain. The server now forwards `/__/auth/**` and `/__/firebase/**` to `https://<FIREBASE_PROJECT_ID>.firebaseapp.com` (code: `server/services/firebase-proxy.js`). It switches on by itself when `FIREBASE_AUTH_DOMAIN` is not a `firebaseapp.com`/`web.app` host.

Steps:

1. Set `FIREBASE_AUTH_DOMAIN` to the exact host people use, for example `professor-ui-professorcj-673fff41.apps.mistral.run` (no `https://`). Keep the other Firebase values. Redeploy.
2. Google Cloud Console → APIs & Services → Credentials → the OAuth client used by Firebase (Firebase Console → Authentication → Sign-in method → Google → Web SDK configuration shows its client ID; it is usually named "Web client (auto created by Google Service)"). Add:
   - Authorized JavaScript origin: `https://<your-host>`
   - Authorized redirect URI: `https://<your-host>/__/auth/handler`
   Keep the existing `firebaseapp.com` entries. Changes can take a few minutes to apply.
3. Firebase Console → Authentication → Settings → Authorized domains must contain `<your-host>` (already required above).
4. Check: open `https://<your-host>/__/auth/handler` in a browser. A Firebase page (a blank page or short message) means the proxy works. A Professor UI 404 means `FIREBASE_AUTH_DOMAIN` was not changed or the service was not redeployed.

Use the same host in step 1 to 3 every time the website moves to a new or custom domain.

## Google is cancelled when signing in again after logout

Firebase Auth `1.13.6` can reject a popup before a slow credential exchange has finished (`auth/popup-closed-by-user`), even though the Firebase user arrives shortly afterwards. The app now keeps its auth-state listener alive during that grace period instead of showing cancellation and abandoning the exchange. The bundle uses `@firebase/auth` `1.13.9`, logout resets the popup runtime with full navigation, and obsolete redirect/pending markers are removed rather than requiring the user to clear browsing data.

## Rebuilding the browser bundle

The generated browser bundle is committed so Koyeb does not need a special build command. After editing `client/firebase-auth.js`, run:

```sh
npm install
npm run build:firebase
npm test
```

Do not edit `web/assets/js/lib/firebase-auth.js` directly; it is generated by esbuild.

## Automatic deployment

`.github/workflows/deploy-koyeb.yml` runs the complete test suite on every push to `main`, then deploys the exact tracked source to the existing `professor-ui/web` Koyeb service with the Koyeb CLI. The workflow waits for the deployment health result.

The repository requires the encrypted Actions secret `KOYEB_API_TOKEN`. Deployment uses a source archive created by the GitHub runner, so no Koyeb GitHub App installation or repository-wide access is required. Local files, `node_modules`, test artifacts and untracked secrets are never included in the deployment archive.
