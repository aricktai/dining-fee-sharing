'use strict';

const { test: base, expect } = require('@playwright/test');
const { startServer } = require('./server.cjs');
const { createMockApi } = require('./mock-api.cjs');
const { now, syntheticPassword } = require('../fixtures/data.cjs');

const test = base.extend({
  server: [async ({}, use) => {
    const server = await startServer();
    try {
      await use(server);
    } finally {
      await server.close();
    }
  }, { scope: 'worker' }],
  baseURL: async ({ server }, use) => use(server.origin),
  // Secondary transport guard. The loopback server refuses proxy requests and CONNECT.
  proxy: async ({ server }, use) => use({ server: server.origin, bypass: '127.0.0.1' }),
  api: [async ({ context, server }, use, testInfo) => {
    const api = createMockApi();
    const failures = [];
    context.on('weberror', error => failures.push(error.error().message));
    await context.addInitScript(() => {
      for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) {
        Object.defineProperty(window, name, { value: undefined, configurable: false });
      }
    });
    await context.routeWebSocket('**/*', async socket => {
      api.unexpected.push('WebSocket ' + socket.url());
      await socket.close({ code: 1008, reason: 'Network denied by browser test' });
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const label = method + ' ' + url.href;
      if (url.origin === server.origin && method === 'GET') {
        if (url.pathname === '/' && !url.search) return route.continue();
        if (url.pathname === '/favicon.ico' && !url.search) return route.fulfill({ status: 204 });
      }
      try {
        const body = request.postData();
        const entry = { method, url, body: body && url.pathname !== '/api/interpreter' ? JSON.parse(body) : body,
          authorization: (await request.headerValue('authorization')) ?? '' };
        api.requests.push(entry);
        const response = await api.respond(entry);
        if (response) {
          return await route.fulfill({
            ...response,
            headers: { 'Access-Control-Allow-Origin': server.origin, ...response.headers },
          });
        }
        api.unexpected.push(label);
      } catch (error) {
        api.unexpected.push(label + ' (' + error.message + ')');
      }
      await route.abort('blockedbyclient');
    });

    await use(api);
    if (api.unexpected.length) {
      await testInfo.attach('blocked-network', { body: api.unexpected.join('\n'), contentType: 'text/plain' });
    }
    expect(api.unexpected, 'Unexpected browser network request(s) were blocked').toEqual([]);
    expect(failures, 'Unhandled page exceptions').toEqual([]);
  }, { auto: true }],
  page: async ({ api, page }, use) => {
    // The context guard must be ready before any navigation or popup.
    await page.clock.setFixedTime(new Date(now));
    await use(page);
  },
});

async function openApp(page) {
  await page.goto('/');
  await expect(page.locator('#todayRecords')).toContainText('合成今日餐');
  await expect(page.locator('#walletSummary .wallet-chip')).toHaveCount(5);
}

async function login(page, password = syntheticPassword) {
  await page.locator('#historyPassword').fill(password);
  await page.locator('#loginSubmit').click();
}

async function openHistory(page) {
  await page.getByRole('button', { name: /歷史紀錄/ }).click();
  await expect(page.locator('#modal')).toBeVisible();
  await login(page);
  await expect(page.locator('#historyRecords')).toContainText('合成待結清');
}

async function answerDialogs(page, action, answers) {
  const seen = [];
  const handler = async dialog => {
    const index = seen.length;
    seen.push({ type: dialog.type(), message: dialog.message() });
    const answer = answers[index];
    if (answer === false || answer === undefined) await dialog.dismiss();
    else await dialog.accept(typeof answer === 'string' ? answer : undefined);
  };
  page.on('dialog', handler);
  try {
    await action();
    await expect.poll(() => seen.length).toBe(answers.length);
    return seen.map(item => item.message);
  } finally {
    page.off('dialog', handler);
  }
}

async function fillMeal(page, { total = '100', sideDish = '', name = '合成新增餐', diners = ['A', 'S'] } = {}) {
  for (const person of diners) {
    await page.locator('#people').getByRole('button', { name: person, exact: true }).click();
  }
  await page.locator('#restaurant').fill(name);
  await page.locator('#total').fill(total);
  await page.locator('#sideDishTotal').fill(sideDish);
}

const save = page => page.getByRole('button', { name: /儲存今日紀錄/ }).click();

module.exports = { test, expect, openApp, login, openHistory, answerDialogs, fillMeal, save };
