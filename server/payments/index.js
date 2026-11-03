'use strict';
const crypto = require('node:crypto');

/**
 * PaymentProvider interface (every provider implements these):
 *   name                                   string
 *   createCheckout({ order, user, asset, returnUrl }) -> { reference, mode: 'inline'|'redirect', redirectUrl? }
 *   charge({ order, card })                -> { status: 'succeeded'|'declined', reference, brand?, last4?, reason? }   (inline providers only)
 *   verifyWebhook(rawBody: Buffer, headers) -> event { id, type: 'payment.succeeded'|'payment.failed'|'refund.succeeded', orderNumber, reference }  (throws when the signature is wrong)
 *   refund({ order })                      -> { status: 'succeeded'|'failed', reference }
 * Card numbers are only ever passed through memory to `charge`. They are never stored or logged.
 */
function create(config, repos) {
  const name = config.payment.provider;
  if (name === 'mock') return require('./mock').create(config);
  throw new Error(`Unknown PAYMENT_PROVIDER "${name}". Only "mock" ships by default. Add a provider in server/payments/ implementing the interface in server/payments/index.js.`);
}

const sign = (secret, body) => crypto.createHmac('sha256', secret).update(body).digest('hex');
module.exports = { create, sign };
