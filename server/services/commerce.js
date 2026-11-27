'use strict';
const { bad, conflict, forbidden, notFound, HttpError } = require('../util/errors');

function create({ config, repos, payments, mailer }) {
  const money = (n) => {
    const d = config.store.minorUnits; const v = n / 10 ** d;
    try { return new Intl.NumberFormat('en', { style: 'currency', currency: config.store.currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(v); } catch { return `${config.store.currency} ${v}`; }
  };
  const requireVerified = (user) => { if (!user.emailVerified) throw forbidden('email_not_verified', 'Please confirm your email first.'); };

  // Paid items are switched off: PAID_ENABLED=0 (the default) means every route
  // that could create an order, take a card or move money refuses up front. The
  // code below it is untouched and starts working again the moment the switch is
  // turned on with a real provider connected.
  const paidOff = () => !config.payment.enabled;
  const paidDisabled = () => new HttpError(404, 'paid_disabled', 'Paid items are not available.');

  async function applyPaid(order, { brand, last4, reference }) {
    const done = await repos.orders.transition(order.id, ['pending', 'failed'], { status: 'paid', paid_at: new Date().toISOString(), card_brand: brand || null, card_last4: last4 || null, provider_ref: reference || order.providerRef, failure_reason: null });
    if (!done) return false;
    if (order.userId) await repos.entitlements.grant({ userId: order.userId, assetId: order.assetId, source: 'purchase', orderId: order.id });
    if (order.userId) {
      const user = await repos.users.byId(order.userId);
      if (user) mailer.send({ to: user.email, ...mailer.templates.receipt({ brand: config.store.name, name: user.name, order, amountText: money(order.amount), link: `${config.appUrl}/dashboard/library` }) }).catch((e) => console.error('[mail] receipt failed:', e.message));
    }
    return true;
  }
  async function applyRefund(order) {
    const done = await repos.orders.transition(order.id, ['paid'], { status: 'refunded', refunded_at: new Date().toISOString() });
    if (done) await repos.entitlements.revokeByOrder(order.id);
    return done;
  }

  return {
    money,
    paidEnabled: () => config.payment.enabled,
    async claimFree(user, asset) {
      requireVerified(user);
      if (asset.status !== 'published') throw notFound('That item is not available.');
      if (!asset.isFree) throw bad('not_free', paidOff() ? 'Paid items are not available. Only free items can be added.' : 'This item is not free.');
      const r = await repos.entitlements.grant({ userId: user.id, assetId: asset.id, source: 'free' });
      return { added: r.created || r.reactivated };
    },

    async startCheckout(user, asset) {
      if (paidOff()) throw paidDisabled();
      if (config.production && payments.name === 'mock') throw new HttpError(503, 'payment_unavailable', 'Payments are not available yet. No card details are accepted.');
      requireVerified(user);
      if (asset.status !== 'published') throw notFound('That item is not available.');
      if (asset.isFree) throw bad('is_free', 'This item is free. Use "Get free code".');
      if (await repos.entitlements.has(user.id, asset.id)) throw conflict('already_owned', 'You already own this item.');
      const mine = await repos.orders.listForUser(user.id);
      let order = mine.find((o) => o.assetId === asset.id && o.status === 'pending' && o.amount === asset.price && Date.now() - new Date(o.createdAt).getTime() < 30 * 60 * 1000);
      if (!order) {
        order = await repos.orders.create({ userId: user.id, customerEmail: user.email, customerName: user.name, assetId: asset.id, assetTitle: asset.title, amount: asset.price, currency: config.store.currency, provider: payments.name });
        const co = await payments.createCheckout({ order, user, asset, returnUrl: `${config.appUrl}/success/${order.number}` });
        order = await repos.orders.update(order.id, { provider_ref: co.reference });
      }
      return order;
    },

    /** Inline (mock) providers: charge the card, then deliver the provider's signed event through the same path as the real webhook. */
    async pay(user, number, card) {
      if (paidOff()) throw paidDisabled();
      if (config.production && payments.name === 'mock') throw new HttpError(503, 'payment_unavailable', 'Payments are not available yet. No card details are accepted.');
      requireVerified(user);
      const order = await repos.orders.byNumber(number);
      if (!order || order.userId !== user.id) throw notFound('Order not found.');
      if (order.status === 'paid') return { status: 'paid', order };
      if (order.status === 'refunded') throw bad('order_closed', 'This order was refunded.');
      if (!payments.charge) throw bad('not_inline', 'This payment provider uses a hosted checkout.');
      if (!card || !card.number) throw bad('card_required', 'Enter your card details.');
      const res = await payments.charge({ order, card });
      const ev = payments.makeEvent(res.status === 'succeeded' ? 'payment.succeeded' : 'payment.failed',
        { orderNumber: order.number, reference: res.reference, brand: res.brand, last4: res.last4, reason: res.reason });
      await this.processWebhook(ev.body, ev.headers);
      const fresh = await repos.orders.byNumber(number);
      return { status: fresh.status, order: fresh, reason: res.reason };
    },

    /** Used by POST /api/webhooks/payment. Verifies the signature, is idempotent per event id, and only moves an order forward once. */
    async processWebhook(raw, headers) {
      if (paidOff()) throw paidDisabled();
      if (config.production && payments.name === 'mock') throw new HttpError(503, 'payment_unavailable', 'Payments are not available yet.');
      let ev;
      try { ev = payments.verifyWebhook(raw, headers); } catch { throw new HttpError(400, 'bad_signature', 'Invalid webhook signature.'); }
      if (!ev || !ev.id || !ev.type) throw bad('bad_event', 'Malformed event.');
      const isNew = await repos.paymentEvents.record(ev.id, ev.type, ev.orderNumber);
      if (!isNew) return { duplicate: true };
      try {
        const order = await repos.orders.byNumber(ev.orderNumber);
        if (!order) return { ignored: true };
        if (ev.type === 'payment.succeeded') await applyPaid(order, { brand: ev.brand, last4: ev.last4, reference: ev.reference });
        else if (ev.type === 'payment.failed') await repos.orders.transition(order.id, ['pending'], { status: 'failed', failure_reason: ev.reason || 'Payment failed', card_brand: ev.brand || null, card_last4: ev.last4 || null });
        else if (ev.type === 'refund.succeeded') await applyRefund(order);
        return { ok: true };
      } catch (e) { await repos.paymentEvents.forget(ev.id); throw e; }
    },

    async refund(number) {
      if (paidOff()) throw paidDisabled();
      const order = await repos.orders.byNumber(number);
      if (!order) throw notFound('Order not found.');
      if (order.status !== 'paid') throw bad('not_refundable', 'Only paid orders can be refunded.');
      const r = await payments.refund({ order });
      if (r.status !== 'succeeded') throw bad('refund_failed', 'The payment provider could not refund this order.');
      await applyRefund(order);
      return repos.orders.byNumber(number);
    },

    async markPaid(number) {
      if (paidOff()) throw paidDisabled();
      const order = await repos.orders.byNumber(number);
      if (!order) throw notFound('Order not found.');
      if (order.status === 'paid') return order;
      if (order.status === 'refunded') throw bad('not_payable', 'A refunded order cannot be marked paid.');
      if (!order.userId) throw bad('no_user', 'The buyer account no longer exists.');
      await applyPaid(order, { reference: order.providerRef });
      return repos.orders.byNumber(number);
    },

    async grantAccess(userId, assetId) {
      const user = await repos.users.byId(userId); const asset = await repos.assets.byId(assetId);
      if (!user || !asset) throw notFound('User or item not found.');
      if (user.email === config.demo.email) throw forbidden('demo_restricted', 'Real item access cannot be granted to the public demo identity.');
      return repos.entitlements.grant({ userId, assetId, source: 'admin' });
    },
    async revokeAccess(userId, assetId) { return { revoked: await repos.entitlements.revoke(userId, assetId) }; },
  };
}
module.exports = { create };
