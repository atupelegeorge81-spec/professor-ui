'use strict';

const crypto = require('node:crypto');
const { HttpError } = require('../util/errors');

const DEFAULT_CERT_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const invalid = () => new HttpError(401, 'firebase_invalid', 'Firebase sign-in could not be verified. Please try again.');

function decodePart(value) {
  try { return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')); }
  catch { throw invalid(); }
}

function publicConfig(config) {
  const f = config.firebase;
  if (!f || !f.enabled) return { enabled: false };
  return {
    enabled: true,
    apiKey: f.apiKey,
    authDomain: f.authDomain,
    projectId: f.projectId,
    storageBucket: f.storageBucket || '',
    messagingSenderId: f.messagingSenderId || '',
    appId: f.appId,
  };
}

function create(config) {
  const firebase = config.firebase;
  let cached = { at: 0, maxAge: 0, certs: null };
  let pending = null;

  async function certificates(force = false) {
    const now = Date.now();
    if (!force && cached.certs && now < cached.at + cached.maxAge) return cached.certs;
    if (pending) return pending;
    pending = (async () => {
      let response;
      try { response = await fetch(firebase.certUrl || DEFAULT_CERT_URL, { signal: AbortSignal.timeout(10000) }); }
      catch { throw new HttpError(503, 'firebase_unavailable', 'Firebase sign-in is temporarily unavailable. Please try again.'); }
      if (!response.ok) throw new HttpError(503, 'firebase_unavailable', 'Firebase sign-in is temporarily unavailable. Please try again.');
      const certs = await response.json();
      const cacheControl = response.headers.get('cache-control') || '';
      const match = /(?:^|,)\s*(?:s-maxage|max-age)=(\d+)/i.exec(cacheControl);
      const seconds = match ? Number(match[1]) : 3600;
      cached = { at: Date.now(), maxAge: Math.max(60, seconds) * 1000, certs };
      return certs;
    })().finally(() => { pending = null; });
    return pending;
  }

  return {
    async verifyIdToken(token) {
      if (!firebase.enabled || typeof token !== 'string' || token.length > 10000) throw invalid();
      const parts = token.split('.');
      if (parts.length !== 3) throw invalid();
      const header = decodePart(parts[0]);
      const payload = decodePart(parts[1]);
      if (header.alg !== 'RS256' || !header.kid) throw invalid();

      let certs = await certificates();
      if (!certs[header.kid]) certs = await certificates(true);
      if (!certs[header.kid]) throw invalid();
      let signature;
      try { signature = Buffer.from(parts[2], 'base64url'); } catch { throw invalid(); }
      const verified = crypto.createVerify('RSA-SHA256').update(`${parts[0]}.${parts[1]}`).verify(certs[header.kid], signature);
      if (!verified) throw invalid();

      const now = Math.floor(Date.now() / 1000);
      const expectedIssuer = `https://securetoken.google.com/${firebase.projectId}`;
      if (payload.aud !== firebase.projectId || payload.iss !== expectedIssuer || !payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) throw invalid();
      if (!Number.isFinite(payload.exp) || !Number.isFinite(payload.iat) || payload.exp < now - 60 || payload.iat > now + 60) throw invalid();
      const provider = payload.firebase && payload.firebase.sign_in_provider;
      if (!['password', 'google.com'].includes(provider)) throw invalid();
      if (!payload.email) throw invalid();

      const identities = (payload.firebase && payload.firebase.identities) || {};
      const googleIds = identities['google.com'];
      return {
        uid: payload.sub,
        email: String(payload.email).toLowerCase(),
        emailVerified: !!payload.email_verified,
        name: payload.name ? String(payload.name) : '',
        picture: payload.picture ? String(payload.picture) : '',
        provider,
        googleId: provider === 'google.com' && Array.isArray(googleIds) && googleIds[0] ? String(googleIds[0]) : null,
      };
    },
  };
}

module.exports = { create, publicConfig, DEFAULT_CERT_URL };
