'use strict';
const smtp = require('./smtp');
const templates = require('./templates');

/** Mailer: SMTP when SMTP_HOST is set, otherwise the dev driver (console + /dev/mailbox). Never throws on missing SMTP. */
function create(config, repos) {
  const m = config.mail;
  const mailer = {
    driver: m.driver,
    templates,
    async send({ to, subject, html, text }) {
      if (m.driver === 'smtp') {
        await smtp.send({ host: m.host, port: m.port, secure: m.secure, user: m.user, pass: m.pass, from: m.from }, { to, subject, html, text });
        return { driver: 'smtp' };
      }
      if (config.production) throw new Error('Email delivery is not configured.');
      if (config.devMailbox || config.env === 'test') await repos.mailbox.add({ to, subject, html, text });
      if (config.env !== 'test') console.log(`\n[mail:dev] To: ${to}\n[mail:dev] Subject: ${subject}\n[mail:dev] ${text.trim().split('\n').filter(Boolean).slice(1, 2).join(' ')}\n`);
      return { driver: 'dev' };
    },
    async health() { return { ok: m.driver === 'smtp' || !config.production, driver: m.driver, detail: m.driver === 'smtp' ? `${m.host}:${m.port}` : (config.production ? 'Email not configured; sign-up and password reset are disabled.' : 'dev mode: codes print in the console and /dev/mailbox') }; },
  };
  return mailer;
}
module.exports = { create };
