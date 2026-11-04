'use strict';

const SUPPORT_EMAIL = 'atupelegeorge81@gmail.com';

/** Fill the public support-contact setting once, without overriding admin edits. */
async function ensureSupportEmail(app) {
  const key = 'store.supportEmail';
  const current = await app.repos.settings.get(key);
  if (current) return { email: current, changed: false };
  await app.repos.settings.set(key, SUPPORT_EMAIL);
  return { email: SUPPORT_EMAIL, changed: true };
}

module.exports = { SUPPORT_EMAIL, ensureSupportEmail };
