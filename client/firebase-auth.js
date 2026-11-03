import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  onIdTokenChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
  deleteUser,
} from 'firebase/auth';

let auth;
export function configure(config) {
  if (!config || !config.enabled) throw new Error('Firebase Authentication is not configured.');
  if (!auth) {
    const app = getApps().find((item) => item.name === 'professor-ui') || initializeApp(config, 'professor-ui');
    auth = getAuth(app);
  }
  return {
    auth,
    GoogleAuthProvider,
    signInWithPopup,
    signInWithRedirect,
    getRedirectResult,
    onIdTokenChanged,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendEmailVerification,
    sendPasswordResetEmail,
    updateProfile,
    signOut,
    deleteUser,
  };
}

export function mobileGoogleFlow() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.matchMedia('(max-width: 760px)').matches;
}
