import { configure } from './firebase-auth.js?v=20261104-googlefix4';
import { cfg, safeNext } from './dom.js?v=20261104-googlefix4';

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

async function credentialWithLateRecovery(popup, authState, graceMs = 5000) {
  try {
    return await Promise.race([popup, authState]);
  } catch (error) {
    if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error && error.code)) throw error;
    // Firebase issue #10407: on a slow mobile connection the popup can report
    // cancellation while its credential exchange is still completing. Keep
    // listening briefly for that real user instead of losing a valid sign-in.
    let timer;
    try {
      return await Promise.race([
        authState,
        new Promise((_, reject) => { timer = setTimeout(() => reject(error), graceMs); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}

export async function signInGoogle(next, api) {
  const f = firebase();
  const provider = new f.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  // Remove state left by the retired redirect implementation. Popup sign-in
  // itself needs no pending marker in sessionStorage.
  sessionStorage.removeItem('pui_firebase_next');
  sessionStorage.removeItem('pui_firebase_google_pending');
  const initialUid = f.auth.currentUser && f.auth.currentUser.uid;
  let unsubscribe = () => {};
  const authState = new Promise((resolve) => {
    let first = true;
    unsubscribe = f.onIdTokenChanged(f.auth, (user) => {
      if (first) { first = false; return; }
      if (user && user.uid !== initialUid && user.providerData.some((item) => item.providerId === 'google.com')) resolve({ user });
    });
  });
  try {
    // Do not await anything before opening the popup: mobile browsers require
    // this call to remain synchronous with the user's click.
    const popup = f.signInWithPopup(f.auth, provider);
    const credential = await credentialWithLateRecovery(popup, authState);
    return await exchange(credential.user, api, { intent: 'google' });
  } finally {
    unsubscribe();
  }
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
  sessionStorage.removeItem('pui_firebase_next');
  sessionStorage.removeItem('pui_firebase_google_pending');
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
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
    'auth/operation-not-supported-in-this-environment': 'This browser cannot open Google sign-in. Please try Chrome or Safari.',
    'auth/unauthorized-domain': 'This website domain is not authorized in Firebase Authentication yet.',
    'auth/network-request-failed': 'Could not reach Firebase. Check your connection and try again.',
    'auth/no-current-user': 'Open this page in the browser where you signed up, or log in again.',
    'auth/requires-recent-login': 'Please log in again to finish this secure action.',
  };
  return messages[code] || (error && error.message) || 'Authentication failed. Please try again.';
}
