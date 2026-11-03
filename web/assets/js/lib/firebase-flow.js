import { configure, mobileGoogleFlow } from './firebase-auth.js?v=20261103-mobilefix1';
import { cfg, safeNext } from './dom.js?v=20261103-mobilefix1';

let sdk;
function firebase() {
  if (!cfg.firebase || !cfg.firebase.enabled) throw new Error('Firebase Authentication is not configured.');
  if (!sdk) sdk = configure(cfg.firebase);
  return sdk;
}
export const firebaseEnabled = () => !!(cfg.firebase && cfg.firebase.enabled);
export const missingFirebaseUser = (error) => ['auth/user-not-found', 'auth/invalid-credential', 'auth/wrong-password'].includes(error && error.code);

export async function exchange(user, api, { name, intent = 'login', force = false } = {}) {
  const idToken = await user.getIdToken(force);
  return api.post('/api/auth/firebase', { idToken, name, intent });
}

function verificationUrl(next, email) {
  const url = new URL('/verify-email', location.origin);
  url.searchParams.set('firebase', '1');
  url.searchParams.set('next', safeNext(next));
  if (email) url.searchParams.set('email', email);
  return url.toString();
}

export async function signUpEmail({ name, email, password, next }, api) {
  const f = firebase();
  const credential = await f.createUserWithEmailAndPassword(f.auth, email, password);
  try {
    await f.updateProfile(credential.user, { displayName: name }).catch(() => {});
    const out = await exchange(credential.user, api, { name, intent: 'signup' });
    let emailSent = false;
    if (out.needsVerification) {
      try {
        await f.sendEmailVerification(credential.user, { url: verificationUrl(next, email), handleCodeInApp: false });
        emailSent = true;
      } catch { /* The verify page can resend after Firebase's rate limit. */ }
    }
    return { ...out, emailSent, firebaseUser: credential.user, next: safeNext(next) };
  } catch (error) {
    // Do not leave an orphan Firebase account when our database rejects the
    // signup (for example, an existing legacy account with the same email).
    await f.deleteUser(credential.user).catch(() => {});
    throw error;
  }
}

export async function signInEmail({ email, password }, api) {
  const f = firebase();
  const credential = await f.signInWithEmailAndPassword(f.auth, email, password);
  return exchange(credential.user, api, { intent: 'login' });
}

export async function signInGoogle(next, api) {
  const f = firebase();
  const provider = new f.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  sessionStorage.setItem('pui_firebase_next', safeNext(next));
  if (mobileGoogleFlow()) {
    await f.signInWithRedirect(f.auth, provider);
    return { redirect: true };
  }
  let credential;
  try { credential = await f.signInWithPopup(f.auth, provider); }
  catch (error) {
    if (['auth/popup-blocked', 'auth/cancelled-popup-request', 'auth/operation-not-supported-in-this-environment'].includes(error.code)) {
      await f.signInWithRedirect(f.auth, provider);
      return { redirect: true };
    }
    throw error;
  }
  return exchange(credential.user, api, { intent: 'google' });
}

export async function completeGoogleRedirect(api) {
  if (!firebaseEnabled()) return null;
  const f = firebase();
  const credential = await f.getRedirectResult(f.auth);
  if (!credential || !credential.user) return null;
  const stored = sessionStorage.getItem('pui_firebase_next');
  sessionStorage.removeItem('pui_firebase_next');
  const next = safeNext(stored);
  const out = await exchange(credential.user, api, { intent: 'google' });
  return { ...out, next };
}

async function currentUser() {
  const f = firebase();
  if (f.auth.authStateReady) await f.auth.authStateReady();
  return f.auth.currentUser;
}

export async function verifyCurrentEmail(next, api) {
  const f = firebase();
  const user = await currentUser();
  if (!user) throw Object.assign(new Error('Open this page in the browser where you signed up, or log in again.'), { code: 'auth/no-current-user' });
  await user.reload();
  if (!user.emailVerified) return { needsVerification: true, email: user.email };
  return exchange(user, api, { intent: 'verify', force: true });
}

export async function resendVerification(next) {
  const f = firebase();
  const user = await currentUser();
  if (!user) throw Object.assign(new Error('Open this page in the browser where you signed up, or log in again.'), { code: 'auth/no-current-user' });
  await f.sendEmailVerification(user, { url: verificationUrl(next, user.email), handleCodeInApp: false });
  return { cooldown: 60 };
}

export async function sendReset(email) {
  const f = firebase();
  const url = new URL('/login', location.origin);
  url.searchParams.set('reset', '1');
  await f.sendPasswordResetEmail(f.auth, email, { url: url.toString(), handleCodeInApp: false });
}

export async function logoutFirebase() {
  if (!firebaseEnabled()) return;
  const f = firebase();
  await f.signOut(f.auth).catch(() => {});
}

export function firebaseError(error) {
  const code = error && error.code;
  const messages = {
    'auth/invalid-credential': 'Email or password is not right.',
    'auth/user-not-found': 'Email or password is not right.',
    'auth/wrong-password': 'Email or password is not right.',
    'auth/email-already-in-use': 'An account with this email already exists. Try logging in.',
    'auth/weak-password': 'Use a stronger password with at least 8 characters.',
    'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
    'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
    'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
    'auth/unauthorized-domain': 'This website domain is not authorized in Firebase Authentication yet.',
    'auth/network-request-failed': 'Could not reach Firebase. Check your connection and try again.',
    'auth/no-current-user': 'Open this page in the browser where you signed up, or log in again.',
    'auth/requires-recent-login': 'Please log in again to finish this secure action.',
  };
  return messages[code] || (error && error.message) || 'Authentication failed. Please try again.';
}
