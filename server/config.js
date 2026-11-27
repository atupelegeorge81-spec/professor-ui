'use strict';
// Loads .env (no dependency) and builds one config object. Every switch between local and real
// services (database, storage, mail, Google, payments) is read here, so switching is a .env change.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PUBLIC_DEMO_EMAIL } = require('./util/demo');

const ROOT = path.resolve(__dirname, '..');

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}

function resolvePath(p) { return path.isAbsolute(p) ? p : path.resolve(ROOT, p); }
const bool = (v, d = false) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(String(v)));
const int = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };

/** build(overrides) -> config. Overrides win over process.env, which wins over .env. */
function build(overrides = {}) {
  const fileEnv = overrides.__noEnvFile ? {} : parseEnvFile(path.join(ROOT, '.env'));
  const env = { ...fileEnv, ...process.env, ...overrides };
  const production = env.NODE_ENV === 'production';
  const dataDir = resolvePath(env.DATA_DIR || './data');
  fs.mkdirSync(dataDir, { recursive: true });

  let secret = env.SESSION_SECRET;
  if (!secret) {
    if (production) throw new Error('SESSION_SECRET is required when NODE_ENV=production');
    // Development only: keep one random secret on disk so sessions survive restarts.
    const f = path.join(dataDir, '.dev-secret');
    if (fs.existsSync(f)) secret = fs.readFileSync(f, 'utf8').trim();
    else { secret = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(f, secret, { mode: 0o600 }); }
  }

  const appUrl = (env.APP_URL || (env.KOYEB_PUBLIC_DOMAIN ? `https://${env.KOYEB_PUBLIC_DOMAIN}` : `http://localhost:${env.PORT || 3000}`)).replace(/\/$/, '');
  const smtpHost = env.SMTP_HOST || '';

  return {
    root: ROOT,
    env: production ? 'production' : (env.NODE_ENV === 'test' ? 'test' : 'development'),
    production,
    port: int(env.PORT, 3000),
    appUrl,
    secure: appUrl.startsWith('https://') || production,
    secret,
    dataDir,
    store: {
      name: env.STORE_NAME || 'Professor UI',
      currency: env.CURRENCY || 'TZS',
      minorUnits: int(env.CURRENCY_MINOR_UNITS, 0),
    },
    admin: { email: (env.ADMIN_EMAIL || '').toLowerCase(), password: env.ADMIN_PASSWORD || '' },
    // Explicit opt-in. This reserved identity never receives a password, Google
    // account or real entitlements; each demo session expires after one hour.
    demo: { enabled: bool(env.DEMO_ENABLED, false), email: PUBLIC_DEMO_EMAIL, sessionTtlMs: 60 * 60 * 1000 },
    db: { url: env.DATABASE_URL || 'sqlite:./data/professor-ui.db' },
    storage: {
      driver: (env.STORAGE_DRIVER || 'local').toLowerCase(),
      localDir: resolvePath(env.STORAGE_LOCAL_DIR || './data/storage'),
      s3: {
        bucket: env.S3_BUCKET || '', endpoint: env.S3_ENDPOINT || '', region: env.S3_REGION || 'auto',
        accessKeyId: env.S3_ACCESS_KEY_ID || '', secretAccessKey: env.S3_SECRET_ACCESS_KEY || '',
        forcePathStyle: bool(env.S3_FORCE_PATH_STYLE, true),
      },
    },
    stores: {
      session: (env.SESSION_STORE || 'db').toLowerCase(),
      rateLimit: (env.RATE_LIMIT_STORE || 'memory').toLowerCase(),
    },
    mail: {
      driver: smtpHost ? 'smtp' : 'dev',
      host: smtpHost, port: int(env.SMTP_PORT, 587), secure: bool(env.SMTP_SECURE, false),
      user: env.SMTP_USER || '', pass: env.SMTP_PASS || '',
      from: env.MAIL_FROM || 'Professor UI <no-reply@professor-ui.local>',
    },
    google: {
      clientId: env.GOOGLE_CLIENT_ID || '', clientSecret: env.GOOGLE_CLIENT_SECRET || '',
      authUrl: env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token',
      userInfoUrl: env.GOOGLE_USERINFO_URL || 'https://openidconnect.googleapis.com/v1/userinfo',
    },
    firebase: {
      enabled: !!(env.FIREBASE_API_KEY && env.FIREBASE_AUTH_DOMAIN && env.FIREBASE_PROJECT_ID && env.FIREBASE_APP_ID),
      apiKey: env.FIREBASE_API_KEY || '', authDomain: env.FIREBASE_AUTH_DOMAIN || '',
      projectId: env.FIREBASE_PROJECT_ID || '', appId: env.FIREBASE_APP_ID || '',
      storageBucket: env.FIREBASE_STORAGE_BUCKET || '', messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID || '',
      // When authDomain is the website's own host (recommended), /__/auth/** is proxied to the upstream Firebase hosting domain.
      proxyAuth: !!env.FIREBASE_AUTH_DOMAIN && !/(^|\.)(firebaseapp\.com|web\.app)$/i.test(env.FIREBASE_AUTH_DOMAIN),
      upstream: env.FIREBASE_AUTH_PROXY_UPSTREAM || `https://${env.FIREBASE_PROJECT_ID || ''}.firebaseapp.com`,
      certUrl: env.FIREBASE_CERT_URL || 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    },
    payment: {
      // Master switch for everything that sells something. Off means: no prices,
      // no checkout, no orders, no payment wording anywhere the public can see.
      // The whole paid codebase stays in the repository, unused, ready to be
      // switched back on with PAID_ENABLED=1. Free accounts and free downloads
      // are not affected.
      enabled: bool(env.PAID_ENABLED, false),
      provider: (env.PAYMENT_PROVIDER || 'mock').toLowerCase(),
      webhookSecret: env.PAYMENT_WEBHOOK_SECRET || crypto.createHmac('sha256', secret).update('payment-webhook').digest('hex'),
      apiKey: env.PAYMENT_API_KEY || '',
    },
    limits: {
      jsonBytes: 1024 * 1024,
      uploadBytes: int(env.MAX_UPLOAD_MB, 60) * 1024 * 1024,
      codeZipBytes: int(env.MAX_CODE_ZIP_MB, 50) * 1024 * 1024,
      coverBytes: 3 * 1024 * 1024,
      previewBytes: 8 * 1024 * 1024,
    },
    authLimits: { codeTtlMs: 10 * 60 * 1000, maxAttempts: 5, resendCooldownMs: 60 * 1000, sessionTtlMs: 30 * 24 * 3600 * 1000 },
    devMailbox: !production && bool(env.DEV_MAILBOX, true),
    rateScale: Number(env.RATE_LIMIT_SCALE || 1),
    web: path.join(ROOT, 'web'),
  };
}

module.exports = { build, ROOT, parseEnvFile };
