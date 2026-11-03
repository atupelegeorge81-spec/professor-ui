// Tiny fetch wrapper: JSON in/out, CSRF header from the cookie, errors as ApiError.
export class ApiError extends Error {
  constructor(status, body) {
    const e = (body && body.error) || {};
    super(e.message || 'Something went wrong. Please try again.');
    this.status = status; this.body = body; this.code = e.code || 'error'; this.extra = e;
  }
}
const csrf = () => (document.cookie.split('; ').find((c) => c.startsWith('pui_csrf=')) || '').split('=')[1] || '';

async function call(method, url, body, opts = {}) {
  const headers = { Accept: 'application/json' };
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  if (method !== 'GET') {
    // The cookie is set on the first page load; if it is missing, make one cheap call to get it.
    if (!csrf()) await fetch('/api/config');
    headers['X-CSRF-Token'] = decodeURIComponent(csrf());
  }
  let res;
  try { res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin', signal: opts.signal }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new ApiError(0, { error: { code: 'offline', message: 'Could not reach the server. Check your connection and try again.' } }); }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json().catch(() => null) : null;
  if (method === 'POST' && /^\/api\/(auth|checkout)\//.test(url) && !/logout|demo/.test(url)) { try { window.dispatchEvent(new CustomEvent('prof:mood', { detail: { mood: res.ok ? (url.includes('/auth/') ? 'yes' : 'none') : (res.status < 500 ? 'no' : 'dizzy') } })); } catch { /* decoration only */ } }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
export const api = {
  get: (u, o) => call('GET', u, undefined, o),
  post: (u, b, o) => call('POST', u, b === undefined ? {} : b, o),
  patch: (u, b) => call('PATCH', u, b),
  put: (u, b) => call('PUT', u, b),
  del: (u, b) => call('DELETE', u, b),
  form: (method, u, fd) => call(method, u, fd),
  // Stop stale page GETs on navigation. Mutations are allowed to complete at
  // the server, but their response is ignored once the originating page ends.
  withScope(scope) {
    const closed = () => new DOMException('Page is no longer active.', 'AbortError');
    const run = async (method, url, body, opts = {}) => {
      if (scope.signal.aborted) throw closed();
      const request = method === 'GET' ? { ...opts, signal: scope.signal } : opts;
      const result = await call(method, url, body, request);
      if (scope.signal.aborted) throw closed();
      return result;
    };
    return {
      get: (u, o) => run('GET', u, undefined, o),
      post: (u, b, o) => run('POST', u, b === undefined ? {} : b, o),
      patch: (u, b) => run('PATCH', u, b),
      put: (u, b) => run('PUT', u, b),
      del: (u, b) => run('DELETE', u, b),
      form: (method, u, fd) => run(method, u, fd),
    };
  },
};
export const qs = (o) => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => { if (v !== '' && v !== undefined && v !== null && v !== false) p.set(k, v); }); const s = p.toString(); return s ? `?${s}` : ''; };
