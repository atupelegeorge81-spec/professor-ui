'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { makeApp } = require('./helpers/harness');
const { SUPPORT_EMAIL, ensureSupportEmail } = require('../server/services/support');

test('support email fills an empty setting, reaches public pages and preserves later admin edits', async () => {
  const app = await makeApp();
  try {
    const client = app.newClient();
    await app.repos.settings.set('store.supportEmail', '');

    const first = await ensureSupportEmail(app);
    assert.deepEqual(first, { email: SUPPORT_EMAIL, changed: true });
    assert.equal(await app.repos.settings.get('store.supportEmail'), SUPPORT_EMAIL);

    const help = await client.get('/help');
    assert.equal(help.status, 200);
    assert.ok(help.text.includes(SUPPORT_EMAIL));

    await app.repos.settings.set('store.supportEmail', 'owner@example.com');
    const second = await ensureSupportEmail(app);
    assert.deepEqual(second, { email: 'owner@example.com', changed: false });
    assert.equal(await app.repos.settings.get('store.supportEmail'), 'owner@example.com');
    assert.ok((await client.get('/help')).text.includes('owner@example.com'));
  } finally {
    await app.close();
  }
});
