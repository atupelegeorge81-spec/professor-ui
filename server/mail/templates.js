'use strict';
// Branded HTML email templates (table layout + inline styles so they survive Gmail/Outlook).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function shell({ brand, preheader, title, body, footer }) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#0b0c0c;font-family:Inter,Segoe UI,Arial,sans-serif;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0c0c;padding:32px 12px;"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;">
<tr><td style="padding:0 4px 20px;font-size:18px;font-weight:700;color:#f2f4f3;">
<span style="display:inline-block;width:26px;height:26px;line-height:26px;text-align:center;border-radius:8px;background:#8f9bff;color:#0b0c0c;font-weight:800;margin-right:8px;">P</span>${esc(brand)}</td></tr>
<tr><td style="background:#121413;border-radius:20px;padding:32px 28px;color:#f2f4f3;">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;font-weight:600;color:#f2f4f3;">${esc(title)}</h1>
${body}
</td></tr>
<tr><td style="padding:18px 8px;font-size:14px;line-height:1.5;color:#a4aaa7;">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

const p = (t) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#c9cfcc;">${t}</p>`;
const codeBox = (c) => `<div style="margin:20px 0;padding:18px 0;text-align:center;border-radius:16px;background:#1f2220;font-size:34px;letter-spacing:10px;font-weight:700;color:#f2f4f3;font-family:Consolas,Menlo,monospace;">${esc(c)}</div>`;

function verifyEmail({ brand, name, code, minutes }) {
  const first = esc((name || '').split(' ')[0] || 'there');
  return {
    subject: `${code} is your ${brand} verification code`,
    text: `Hi ${name || 'there'},\n\nYour ${brand} verification code is ${code}. It expires in ${minutes} minutes.\n\nIf you did not create an account, you can ignore this email.\n`,
    html: shell({ brand, preheader: `Your code is ${code}`, title: 'Confirm your email',
      body: p(`Hi ${first}, enter this code to finish creating your account.`) + codeBox(code) + p(`The code expires in ${minutes} minutes. Never share it with anyone.`),
      footer: 'You got this email because someone signed up with this address. If it was not you, just ignore it.' }),
  };
}

function resetPassword({ brand, name, code, minutes }) {
  const first = esc((name || '').split(' ')[0] || 'there');
  return {
    subject: `${code} is your ${brand} password reset code`,
    text: `Hi ${name || 'there'},\n\nYour ${brand} password reset code is ${code}. It expires in ${minutes} minutes.\n\nIf you did not ask for this, ignore this email. Your password stays the same.\n`,
    html: shell({ brand, preheader: `Reset code ${code}`, title: 'Reset your password',
      body: p(`Hi ${first}, use this code to choose a new password.`) + codeBox(code) + p(`The code expires in ${minutes} minutes. After you reset, every device is logged out.`),
      footer: 'If you did not ask for a reset, ignore this email. Your password stays the same.' }),
  };
}

function receipt({ brand, name, order, amountText, link }) {
  return {
    subject: `Your ${brand} receipt ${order.number}`,
    text: `Hi ${name},\n\nThanks for your purchase of ${order.assetTitle} (${amountText}). Order ${order.number}.\nOpen your library: ${link}\n`,
    html: shell({ brand, preheader: `Receipt ${order.number}`, title: 'Thanks for your purchase',
      body: p(`<b style="color:#f2f4f3;">${esc(order.assetTitle)}</b> is now in your library.`) + p(`Order ${esc(order.number)} &middot; ${esc(amountText)}`) +
        `<a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#8f9bff;color:#0b0c0c;font-weight:600;text-decoration:none;">Open your library</a>`,
      footer: 'Keep this email as your receipt.' }),
  };
}

module.exports = { verifyEmail, resetPassword, receipt };
