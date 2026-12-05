'use strict';

const { test, expect, openApp } = require('./helpers/browser-fixture.cjs');

test('negative control: fixture fails when fetch, popup, or WebSocket attempts external access', async ({ page, context, api }) => {
  await openApp(page);
  const url = 'https://not-allowlisted.test.invalid';
  const caught = await page.evaluate(url => fetch(url + '/caught').then(() => false, () => true), url);
  expect(caught).toBe(true);
  const popupPromise = context.waitForEvent('page');
  await page.evaluate(url => { window.open(url + '/popup'); }, url);
  const popup = await popupPromise;
  const closed = await page.evaluate(() => new Promise(resolve => {
    const socket = new WebSocket('wss://not-allowlisted.test.invalid/socket');
    socket.onclose = event => resolve(event.code);
  }));
  expect(closed).toBe(1008);
  await expect.poll(() => api.unexpected.slice().sort()).toEqual([
    'GET ' + url + '/caught',
    'GET ' + url + '/popup',
    'WebSocket wss://not-allowlisted.test.invalid/socket',
  ]);
  await popup.close();
  // Mark expected only after all requests were blocked. The automatic
  // fixture must now fail the test at teardown, or this probe fails the suite.
  test.fail(true, 'Intentional negative control for the network fixture');
});
