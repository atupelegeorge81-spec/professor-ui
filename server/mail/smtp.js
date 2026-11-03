'use strict';
// Small SMTP client (implicit TLS on 465, STARTTLS on 587, plain for local test servers). Replaces nodemailer, which can't be installed here.
const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');

const b64 = (s) => Buffer.from(s).toString('base64');
const wrap76 = (s) => s.replace(/(.{76})/g, '$1\r\n');
const mime = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

function parseAddress(a) {
  const m = String(a).match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/);
  return m ? { name: (m[1] || '').trim(), email: m[2].trim() } : { name: '', email: String(a).trim() };
}

function buildMessage({ from, to, subject, text, html }) {
  const f = parseAddress(from);
  const boundary = '=_pui_' + crypto.randomBytes(12).toString('hex');
  const domain = (f.email.split('@')[1] || 'localhost');
  const head = [
    `From: ${f.name ? `${mime(f.name)} <${f.email}>` : f.email}`, `To: ${to}`, `Subject: ${mime(subject)}`,
    `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@${domain}>`, 'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].join('\r\n');
  const part = (type, body) => `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64(body))}\r\n`;
  return `${head}\r\n\r\n${part('text/plain', text)}${part('text/html', html)}--${boundary}--\r\n`;
}

function connect({ host, port, secure }) {
  return new Promise((resolve, reject) => {
    const s = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    s.setTimeout(20000, () => s.destroy(new Error('SMTP timeout')));
    s.once('error', reject);
    s.once(secure ? 'secureConnect' : 'connect', () => { s.removeListener('error', reject); resolve(s); });
  });
}

function reader(socket) {
  let buf = ''; let waiter = null; let err = null;
  const lines = [];
  const pump = () => { if (waiter && lines.length) { const w = waiter; waiter = null; w.resolve(lines.shift()); } };
  const attach = (s) => {
    s.on('data', (d) => { buf += d.toString('utf8'); let i; while ((i = buf.indexOf('\r\n')) >= 0) { lines.push(buf.slice(0, i)); buf = buf.slice(i + 2); } pump(); });
    s.on('error', (e) => { err = e; if (waiter) { const w = waiter; waiter = null; w.reject(e); } });
    s.on('close', () => { if (waiter) { const w = waiter; waiter = null; w.reject(new Error('SMTP connection closed')); } });
  };
  attach(socket);
  const next = () => new Promise((resolve, reject) => { if (err) return reject(err); waiter = { resolve, reject }; pump(); });
  /** Reads a full (possibly multi-line) reply. */
  async function reply() {
    const out = []; let code;
    for (;;) { const l = await next(); out.push(l); code = +l.slice(0, 3); if (l[3] !== '-') break; }
    return { code, lines: out };
  }
  return { reply, reattach: attach };
}

async function send(opts, msg) {
  const { host, port, secure, user, pass } = opts;
  let socket = await connect({ host, port, secure });
  let r = reader(socket);
  const say = (line) => socket.write(line + '\r\n');
  const expect = async (ok, label) => { const x = await r.reply(); if (!ok.includes(x.code)) throw new Error(`SMTP ${label} failed: ${x.lines.join(' | ')}`); return x; };
  try {
    await expect([220], 'greeting');
    say('EHLO professor-ui.local'); let ehlo = await expect([250], 'EHLO');
    if (!secure && ehlo.lines.some((l) => /STARTTLS/i.test(l))) {
      say('STARTTLS'); await expect([220], 'STARTTLS');
      socket = tls.connect({ socket, servername: host }); await new Promise((res, rej) => { socket.once('secureConnect', res); socket.once('error', rej); });
      r = reader(socket);
      say('EHLO professor-ui.local'); ehlo = await expect([250], 'EHLO');
    }
    if (user) {
      say('AUTH PLAIN ' + b64(`\0${user}\0${pass}`)); await expect([235], 'AUTH');
    }
    const from = parseAddress(opts.from || msg.from).email;
    say(`MAIL FROM:<${from}>`); await expect([250], 'MAIL FROM');
    say(`RCPT TO:<${parseAddress(msg.to).email}>`); await expect([250, 251], 'RCPT TO');
    say('DATA'); await expect([354], 'DATA');
    const body = buildMessage({ ...msg, from: opts.from || msg.from }).replace(/^\./gm, '..');
    socket.write(body + '.\r\n'); await expect([250], 'message');
    say('QUIT'); await r.reply().catch(() => {});
  } finally { socket.destroy(); }
}

module.exports = { send, buildMessage, parseAddress };
