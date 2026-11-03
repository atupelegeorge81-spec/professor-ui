// Navigation bridge: the app installs a soft navigator after boot. If the
// enhancement is unavailable, ordinary same-origin navigation still works.
let handler = null;
export function installNavigator(fn) { handler = fn; }
export function navigate(url, options = {}) {
  const target = new URL(String(url), location.href);
  if (handler && target.origin === location.origin) return handler(target, options);
  if (options.replace) location.replace(target.href); else location.assign(target.href);
  return Promise.resolve();
}
