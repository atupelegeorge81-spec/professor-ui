'use strict';
// The first facets request can finish while a visitor is typing. The search
// box must not be reset before its debounced filter gets a chance to run.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('typing before initial facets resolve preserves the search input and query', async () => {
  let completeFacets;
  const facets = new Promise((resolve) => { completeFacets = resolve; });
  const inputs = new Map(), requests = [];
  let queued;
  function element() {
    return {
      value: '', innerHTML: '', textContent: '', attributes: {},
      addEventListener(type, listener) { inputs.set(`${this.id}:${type}`, listener); },
      setAttribute(name, value) { this.attributes[name] = value; },
    };
  }
  const elements = Object.fromEntries(['sort', 'q', 'active-tag', 'results', 'pager', 'result-count', 'cat-chips', 'search-form'].map((name) => {
    const el = element(); el.id = name; return [`#${name}`, el];
  }));
  const api = {
    get(url) {
      requests.push(url);
      if (url === '/api/assets/facets') return facets;
      if (url.startsWith('/api/assets?')) return Promise.resolve({ total: 1, items: [{ id: 1 }], page: 1, pages: 1 });
      throw new Error(`Unexpected route ${url}`);
    },
  };
  const doc = {};
  const context = {
    document: doc,
    page$: (s) => elements[s], page$$: () => [], pageOn() {}, pageBoot() {}, pageFx() {},
    getUser: () => Promise.resolve(null),
    pageApi: { withScope: () => api },
    qs: (o) => '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString(),
    esc: (v) => String(v), params: () => ({}),
    debounce: (fn) => () => { queued = fn; },
    cfg: { storeName: 'Test store' }, assetCard: () => '<article>sample</article>', ACC: {}, previewHTML: () => '',
    skeletonCards: () => 'loading', errorState: () => 'error', emptyState: () => 'empty', scrollBehavior: () => 'auto',
    location: { pathname: '/explore' }, history: { state: {}, replaceState() {} },
    window: { dispatchEvent() {} }, Event: class {}, scrollTo() {},
  };
  const source = readFileSync(path.resolve(__dirname, '../web/assets/js/pages/explore.js'), 'utf8')
    .replace(/^import .*;$/gm, '')
    .replace('export function mount', 'function mount') + '\nglobalThis.__mount = mount;';
  vm.runInNewContext(source, context);
  context.__mount({ root: {}, signal: { aborted: false } });

  const q = elements['#q']; q.value = 'Neon ';
  inputs.get('q:input')({ target: q });
  assert.equal(typeof queued, 'function');
  completeFacets({ total: 15, categories: [] });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(q.value, 'Neon ', 'initial render must not overwrite input while its search is queued');
  assert.ok(requests.some((u) => u.includes('q=Neon')), 'initial list should already use the visitor input');
  queued();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(q.value, 'Neon', 'debounced search trims as before');
  assert.ok(requests.filter((u) => u.includes('q=Neon')).length >= 2);
});
