'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makeApp } = require('./helpers/harness');

describe('production safety when providers are not configured', () => {
  let app, client;
  before(async () => {
    app = await makeApp({ NODE_ENV: 'production', SMTP_HOST: '', PAYMENT_PROVIDER: 'mock', APP_URL: 'https://example.test' });
    client = app.newClient();
  });
  after(async () => { await app.close(); });

  it('reports sign-up and payment as unavailable', async () => {
    const { json } = await client.get('/api/config');
    assert.equal(json.signupAvailable, false);
    assert.equal(json.checkoutAvailable, false);
  });
  it('does not create accounts or falsely claim to send verification email', async () => {
    const r = await client.post('/api/auth/signup', { name: 'Test Member', email: 'not-created@example.test', password: 'Very-Strong-Password' });
    assert.equal(r.status, 503);
    assert.equal(r.json.error.code, 'email_unavailable');
    assert.equal(await app.repos.users.byEmail('not-created@example.test'), undefined);
    await assert.rejects(() => app.mailer.send({ to: 'x@example.test', subject: 'Code', html: '', text: 'secret' }), /not configured/);
  });
  it('does not accept mock payments or webhooks in production', async () => {
    const c = app.services.commerce;
    const user = { id: 'x', emailVerified: true };
    const item = { status: 'published', isFree: false };
    await assert.rejects(() => c.startCheckout(user, item), (e) => e.code === 'payment_unavailable' && e.status === 503);
    await assert.rejects(() => c.pay(user, 'not-an-order', { number: 'not-a-card' }), (e) => e.code === 'payment_unavailable' && e.status === 503);
    await assert.rejects(() => c.processWebhook(Buffer.from('{}'), {}), (e) => e.code === 'payment_unavailable');
  });
});
