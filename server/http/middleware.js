'use strict';
const { unauthorized, forbidden } = require('../util/errors');

const requireUser = async (ctx, next) => { if (!ctx.user) throw unauthorized(); return next(); };
const requireAdmin = async (ctx, next) => {
  if (!ctx.user) throw unauthorized();
  if (ctx.user.readOnlyDemo || ctx.user.role !== 'admin') throw forbidden('admin_only', 'Admins only.');
  return next();
};
const requireVerified = async (ctx, next) => {
  if (!ctx.user) throw unauthorized();
  if (!ctx.user.emailVerified) throw forbidden('email_not_verified', 'Please confirm your email first.');
  return next();
};
module.exports = { requireUser, requireAdmin, requireVerified };
