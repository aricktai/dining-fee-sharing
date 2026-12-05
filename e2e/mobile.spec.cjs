'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, openApp, openHistory } = require('./helpers/browser-fixture.cjs');
const { longName } = require('./fixtures/data.cjs');

const state = fs.readFileSync(path.join(__dirname, '../docs/CURRENT_STATE.md'), 'utf8');
const version = state.match(/^## Version\s+\*\*(V\d+\.\d+\.\d+)\*\*/m)?.[1];

async function noHorizontalOverflow(page, width) {
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
  }));
  expect(metrics.viewport).toBe(width);
  expect(metrics.scroll, 'page horizontal scroll width').toBeLessThanOrEqual(width + 1);
}

async function controlsFit(page, width, selectors) {
  for (const selector of selectors) {
    const control = page.locator(selector);
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box.x, selector).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, selector).toBeLessThanOrEqual(width + 1);
  }
}

async function capture(page, testInfo, name) {
  const file = testInfo.outputPath(name + '.png');
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled' });
  await testInfo.attach(name, { path: file, contentType: 'image/png' });
}

for (const width of [375, 390, 430]) {
  test('mobile layout at ' + width + 'px keeps forms, history and wallets usable', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page);
    expect(version).toBeTruthy();
    await expect(page.locator('h1 .version')).toHaveText(version);
    await expect(page.locator('#date')).toHaveAttribute('type', 'date');
    await expect(page.locator('#time')).toHaveAttribute('type', 'time');
    await expect(page.locator('#people button')).toHaveCount(5);
    for (const person of ['A', 'S', 'E', 'J', 'P']) {
      await page.locator('#people').getByRole('button', { name: person, exact: true }).click();
    }
    await page.getByRole('button', { name: '個別金額' }).click();
    await page.getByRole('button', { name: '多人付款' }).click();
    await page.locator('#total').fill('12345678.99');
    await page.locator('[data-meal="P"]').fill('12345678.99');
    await page.locator('[data-paid="P"]').fill('12345678.99');
    await controlsFit(page, width, ['h1 .version', '#date', '#time', '#total', '#sideDishTotal', '[data-meal="P"]',
      '[data-paid="P"]', '#walletSummaryCard button']);
    await expect(page.locator('#walletSummary .wallet-negative')).toContainText('-12.5');
    await noHorizontalOverflow(page, width);
    if (width === 390 && testInfo.project.use.browserName === 'webkit') await capture(page, testInfo, 'home-390');

    await openHistory(page);
    await expect(page.locator('#historySection')).toBeVisible();
    const settled = page.locator('#historyRecords .settled-transfer').first();
    await expect(settled).toContainText('已結清｜現金｜');
    expect((await settled.boundingBox()).height, 'compact settled row').toBeLessThanOrEqual(72);
    await controlsFit(page, width, ['#historySearch', '#historySection [data-filter="pending"]']);
    await noHorizontalOverflow(page, width);
    if (width === 390 && testInfo.project.use.browserName === 'webkit') await capture(page, testInfo, 'history-390');

    await page.getByRole('button', { name: /鎖定歷史/ }).click();
    await page.getByRole('button', { name: '錢包管理', exact: true }).click();
    await expect(page.locator('#walletManager .wallet-person')).toHaveCount(5);
    await expect(page.locator('#walletManager .wallet-negative')).toContainText('-12.5');
    await page.getByRole('button', { name: /登入管理/ }).click();
    await controlsFit(page, width, ['#historyPassword', '#loginSubmit']);
    await noHorizontalOverflow(page, width);
    await page.locator('#modal').getByRole('button', { name: '取消' }).click();
    if (width === 390 && testInfo.project.use.browserName === 'webkit') await capture(page, testInfo, 'wallet-390');
  });
}

test('unbroken synthetic restaurant name wraps in a 375px record', async ({ page, api }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  api.data.records[0].restaurant = longName;
  await page.goto('/');
  const title = page.locator('#todayRecords .record > b:first-child');
  await expect(title).toHaveText(longName);
  await noHorizontalOverflow(page, 375);
  await controlsFit(page, 375, ['#todayRecords .record > b:first-child']);
});

test('large wallet balance fits its 375px summary tile without clipping', async ({ page, api }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  api.data.wallets.A = 999999999.99;
  await openApp(page);
  const tile = page.locator('#walletSummary .wallet-chip').first();
  const money = tile.locator('.money');
  await expect(money).toContainText('999,999,999.99');
  const tileBox = await tile.boundingBox();
  const amountBox = await money.boundingBox();
  expect(amountBox.x, 'amount starts inside its tile').toBeGreaterThanOrEqual(tileBox.x);
  expect(amountBox.x + amountBox.width, 'amount ends inside its tile').toBeLessThanOrEqual(tileBox.x + tileBox.width);
  await noHorizontalOverflow(page, 375);
});
