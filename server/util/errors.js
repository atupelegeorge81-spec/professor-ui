'use strict';
class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message || code);
    this.status = status; this.code = code; this.extra = extra;
  }
}
const bad = (code, msg, extra) => new HttpError(400, code, msg, extra);
const unauthorized = (msg = 'Please log in.') => new HttpError(401, 'unauthorized', msg);
const forbidden = (code = 'forbidden', msg = 'You do not have access to this.') => new HttpError(403, code, msg);
const notFound = (msg = 'Not found.') => new HttpError(404, 'not_found', msg);
const conflict = (code, msg) => new HttpError(409, code, msg);
const tooMany = (msg, retryAfter) => new HttpError(429, 'rate_limited', msg, { retryAfter });
module.exports = { HttpError, bad, unauthorized, forbidden, notFound, conflict, tooMany };
