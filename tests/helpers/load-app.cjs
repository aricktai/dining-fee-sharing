'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const htmlPath = path.join(root, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  .filter(([, attrs]) => !/\bsrc\s*=/i.test(attrs))
  .map((match) => match[2]);
const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
const mockOrigin = 'https://dining.test.invalid';
const people = ['A', 'S', 'E', 'J', 'P'];

class TestDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [TestDate.now()]));
  }

  static now() {
    return Date.parse('2026-01-02T03:04:05.000Z');
  }
}

function element(textContent = '') {
  const listeners = new Map();
  const classes = new Set();
  return {
    value: '',
    textContent,
    innerHTML: '',
    dataset: {},
    children: [],
    disabled: false,
    validity: { badInput: false },
    focus() {},
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle(name, enabled = !classes.has(name)) {
        if (enabled) classes.add(name);
        else classes.delete(name);
        return enabled;
      },
    },
    addEventListener: (name, listener) => listeners.set(name, listener),
    dispatch: (name) => listeners.get(name)?.(),
  };
}

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function replaceOnce(source, pattern, replacement) {
  assert.match(source, pattern, 'Expected a harness substitution in index.html');
  return source.replace(pattern, replacement);
}

function loadApp(t, { mutate = (source) => source, authenticated = false, prompts = [] } = {}) {
  assert.equal(inlineScripts.length, 1, 'Update the loader if the single application script changes');
  let source = mutate(inlineScripts[0]);
  // Keep the production functions intact. Substitute configuration and omit the
  // final automatic bootstrap so each test controls when the app makes requests.
  source = replaceOnce(source, /const SUPABASE_URL="[^"]*";/, `const SUPABASE_URL="${mockOrigin}";`);
  source = replaceOnce(source, /const SUPABASE_PUBLISHABLE_KEY="[^"]*";/,
    'const SUPABASE_PUBLISHABLE_KEY="sb_synthetic_test_key";');
  source = replaceOnce(source, /const HISTORY_LOGIN_EMAIL="[^"]*";/,
    'const HISTORY_LOGIN_EMAIL="dining@example.invalid";');
  source = replaceOnce(source, /\binit\(\);\s*$/, '');

  const nodes = new Map(ids.map((id) => [id, element()]));
  const queryNodes = new Map();
  const actionButtons = [element('現金'), element('A 錢包'), element('取消結清')];
  const splitMode = nodes.get('splitMode');
  splitMode.children = [...markup.matchAll(/\bdata-v="([^"]+)"/g)].map(([, v]) =>
    Object.assign(element(), { dataset: { v } }));
  const requests = [];
  const expected = [];
  const blocked = [];
  const alerts = [];
  const confirmations = [];
  const sessionStorage = storage();
  if (authenticated) sessionStorage.setItem('history_access_token', 'synthetic-session');

  function block(message) {
    blocked.push(message);
    throw new Error(message);
  }

  const context = vm.createContext({
    Date: TestDate,
    document: {
      getElementById: (id) => {
        if (nodes.has(id)) return nodes.get(id);
        // The app inserts these nodes into generated markup before looking them up.
        for (const parent of nodes.values()) {
          if (parent.innerHTML.includes(`id="${id}"`)) {
            const child = element();
            nodes.set(id, child);
            return child;
          }
        }
        return null;
      },
      querySelector: (selector) => queryNodes.get(selector) ?? null,
      querySelectorAll: (selector) => selector === '[data-wallet-action]' ? actionButtons : [],
    },
    localStorage: storage(),
    sessionStorage,
    navigator: { geolocation: { getCurrentPosition: () => block('Unexpected geolocation') } },
    window: { open: () => block('Unexpected navigation') },
    XMLHttpRequest: function () { block('Unexpected XMLHttpRequest'); },
    WebSocket: function () { block('Unexpected WebSocket'); },
    EventSource: function () { block('Unexpected EventSource'); },
    AbortController,
    setTimeout,
    clearTimeout,
    alert: (message) => alerts.push(message),
    confirm: (message) => { confirmations.push(message); return true; },
    prompt: () => {
      if (!prompts.length) return block('Unexpected prompt');
      return prompts.shift();
    },
    crypto: { randomUUID: (() => {
      let sequence = 0;
      return () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`;
    })() },
    fetch: async (url, options = {}) => {
      const target = new URL(url);
      if (target.origin !== mockOrigin || target.username || target.password || target.hash) {
        return block(`External fetch blocked: ${target.origin}${target.pathname}`);
      }
      const method = options.method ?? 'GET';
      const route = target.pathname + target.search;
      const next = expected[0];
      if (!next || next.method !== method || next.route !== route) {
        return block(`Unexpected mock request: ${method} ${route}`);
      }
      expected.shift();
      requests.push({
        method, route, body: options.body == null ? null : JSON.parse(options.body),
        authorization: options.headers?.Authorization,
      });
      if (next.wait) await next.wait;
      const { status = 200, body = null } = next;
      return {
        ok: status >= 200 && status < 300,
        status,
        text: async () => body == null ? '' : JSON.stringify(body),
        json: async () => body,
      };
    },
  }, { codeGeneration: { strings: false, wasm: false } });

  // Application handlers may catch fetch failures. Assert at teardown as well so
  // an unexpected request cannot pass merely by showing a generic error message.
  t.after(() => {
    assert.equal(blocked.length, 0, blocked.join('\n'));
    assert.deepEqual(expected.filter(({ optional }) => !optional).map(({ method, route }) => `${method} ${route}`), [],
      'Every planned mock request was exercised');
  });

  const run = (expression) => vm.runInContext(expression, context, { timeout: 1000 });
  new vm.Script(source, { filename: 'index.html (inline script)' })
    .runInContext(context, { timeout: 1000 });

  function input(id, value) {
    const node = nodes.get(id);
    node.value = String(value);
    node.dispatch('input');
  }

  function configureMeal({ participants, total, sideDish = 0 }) {
    nodes.get('date').value = run('todayStr()');
    nodes.get('time').value = '12:30';
    nodes.get('restaurant').value = 'Synthetic café';
    input('total', total);
    input('sideDishTotal', sideDish);
    for (const person of participants) run(`togglePerson(${JSON.stringify(person)})`);
  }

  return {
    run,
    read: (expression) => JSON.parse(run(`JSON.stringify((${expression}))`)),
    node: (id) => context.document.getElementById(id),
    markBadInput: (selector) => queryNodes.set(selector, { validity: { badInput: true } }),
    input,
    configureMeal,
    queue: (...responses) => expected.push(...responses),
    requests,
    alerts,
    confirmations,
    actionButtons,
  };
}

function dollarsToCents(value) {
  const scaled = value * 100;
  const integer = Math.round(scaled);
  assert.ok(Number.isFinite(scaled) && Math.abs(scaled - integer) < 1e-7,
    `Expected a cent-exact amount, got ${value}`);
  return integer;
}

module.exports = { root, htmlPath, markup, ids, inlineScripts, people, loadApp, dollarsToCents };
