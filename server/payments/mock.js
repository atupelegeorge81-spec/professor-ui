'use strict';
// Mock provider. Behaves like a real card processor so the whole flow is testable offline.
//   4000 0000 0000 0002  -> declined
//   anything else that passes a Luhn check -> succeeded
const crypto = require('node:crypto');
const { sign } = require('./index');

const luhn = (num) => { let s = 0; let alt = false; for (let i = num.length - 1; i >= 0; i--) { let n = +num[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; };
const brandOf = (n) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : 'Card');

function create(config) {
  const secret = config.payment.webhookSecret;
  return {
    name: 'mock',
    mode: 'inline',
    async createCheckout({ order }) { return { reference: `mock_co_${crypto.randomBytes(8).toString('hex')}`, mode: 'inline', orderNumber: order.number }; },
    async charge({ card }) {
      const num = String(card.number || '').replace(/\D/g, '');
      const reference = `mock_ch_${crypto.randomBytes(8).toString('hex')}`;
      if (num.length < 13 || num.length > 19 || !luhn(num)) return { status: 'declined', reference, reason: 'The card number is not valid.' };
      if (num === '4000000000000002') return { status: 'declined', reference, reason: 'Your card was declined.', brand: brandOf(num), last4: num.slice(-4) };
      return { status: 'succeeded', reference, brand: brandOf(num), last4: num.slice(-4) };
    },
    /** Build the signed event a real provider would POST to /api/webhooks/payment. */
    makeEvent(type, { orderNumber, reference, id, ...extra }) {
      const body = Buffer.from(JSON.stringify({ id: id || `evt_${crypto.randomBytes(8).toString('hex')}`, type, orderNumber, reference, created: Date.now(), ...extra }));
      return { body, headers: { 'x-pui-signature': sign(secret, body) } };
    },
    verifyWebhook(raw, headers) {
      const given = headers['x-pui-signature'];
      const want = sign(secret, raw);
      const a = Buffer.from(String(given || '')); const b = Buffer.from(want);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('bad_signature');
      return JSON.parse(raw.toString('utf8'));
    },
    async refund() { return { status: 'succeeded', reference: `mock_rf_${crypto.randomBytes(8).toString('hex')}` }; },
    async health() { return { ok: true, driver: 'mock', detail: 'Test cards only. 4000 0000 0000 0002 declines.' }; },
  };
}
module.exports = { create, luhn };
