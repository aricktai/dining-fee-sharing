'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, openApp, openHistory } = require('./helpers/browser-fixture.cjs');
const { longName, past, people } = require('./fixtures/data.cjs');

const state = fs.readFileSync(path.join(__dirname, '../docs/CURRENT_STATE.md'), 'utf8');
const version = state.match(/^## Version\s+\*\*(V\d+\.\d+(?:\.\d+)?)\*\*/m)?.[1];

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

async function visibleTextFits(text, container, { wraps = false } = {}) {
  await expect(text).toBeVisible();
  const metrics = await text.evaluate((node, selector) => {
    const parent = node.closest(selector);
    const bounds = parent.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(node);
    const rectangles = [...range.getClientRects()];
    return {
      inside: rectangles.every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1 &&
        rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1),
      lines: new Set(rectangles.map(rect => rect.top)).size,
      hidesText: [node, parent].some(element => {
        const style = getComputedStyle(element);
        return ['hidden', 'clip'].includes(style.overflowX) || ['hidden', 'clip'].includes(style.overflowY) ||
          style.textOverflow === 'ellipsis';
      }),
    };
  }, container);
  expect(metrics.inside, 'all visible text runs stay in their container').toBe(true);
  expect(metrics.hidesText, 'layout does not hide excess text').toBe(false);
  expect(metrics.lines).toBeGreaterThanOrEqual(wraps ? 2 : 1);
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
    const settled = page.locator('#historyRecords .record').filter({ hasText: '合成已結清' })
      .locator('.settled-transfer');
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

const restaurantNames = [
  { name: '合成經典餐廳', wraps: false },
  { name: 'LooooongSyntheticRestaurant'.repeat(7), wraps: true },
  { name: '合成中文餐館沒有空白'.repeat(18), wraps: true },
  { name: '合成 <b>Soup</b> & "Tea" 特殊餐廳 ' + longName, wraps: true },
];
const balanceGroups = [
  [[0, '0'], [150, '150'], [-50, '-50'], [450, '450'], [123456.78, '123,456.78']],
  [[999999999.99, '999,999,999.99'], [-999999999.99, '-999,999,999.99'],
    [999999999999.99, '999,999,999,999.99'], [-999999999999.99, '-999,999,999,999.99'], [0, '0']],
];

for (const width of [375, 390, 430]) {
  test('record titles and timestamps fit both views at ' + width + 'px', async ({ page, api }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    const template = api.data.records[0];
    for (const [index, { name }] of restaurantNames.entries()) {
      api.data.records.push({ ...template, id: 30 + index, restaurant: name });
      api.data.records.push({ ...template, id: 40 + index, restaurant: name, record_date: past });
    }
    await openApp(page);
    for (const [section, date] of [['#todayRecords', template.record_date], ['#historyRecords', past]]) {
      if (section === '#historyRecords') {
        await openHistory(page);
        await page.locator('#historySearch').fill(past);
      }
      for (const { name, wraps } of restaurantNames) {
        const card = page.locator(section + ' .record').filter({ has: page.getByText(name, { exact: true }) });
        const title = card.locator('b').first();
        await expect(title).toHaveText(name);
        await expect(title.locator('b')).toHaveCount(0);
        await visibleTextFits(title, '.record', { wraps });
        const timestamp = card.locator('span.small').first();
        await expect(timestamp).toHaveText(date + ' ' + template.meal_time);
        await visibleTextFits(timestamp, '.record');
      }
      await noHorizontalOverflow(page, width);
      if (width === 375 && testInfo.project.use.browserName === 'webkit') {
        await capture(page, testInfo, section === '#todayRecords' ? 'long-restaurants-today-375' : 'long-restaurants-history-375');
      }
    }
  });

  test('wallet summary displays whole signed amounts at ' + width + 'px', async ({ page, api }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    for (const [group, balances] of balanceGroups.entries()) {
      for (const [index, [value]] of balances.entries()) api.data.wallets[people[index]] = value;
      await openApp(page);
      const amounts = page.locator('#walletSummary .wallet-chip .money');
      const homeBalances = balances.slice(0, 4);
      await expect(amounts).toHaveText(homeBalances.map(([, value]) => 'NT$ ' + value));
      for (const [index, [value]] of homeBalances.entries()) {
        const money = amounts.nth(index);
        const tile = money.locator('..');
        if (value < 0) await expect(tile).toHaveClass(/wallet-negative/);
        else await expect(tile).not.toHaveClass(/wallet-negative/);
        await visibleTextFits(money, '.wallet-chip');
      }
      await noHorizontalOverflow(page, width);
      if (group === 0) {
        await page.getByRole('button', { name: '錢包管理', exact: true }).click();
        await expect(page.locator('#walletManager .wallet-balance')).toHaveText(balances.map(([, value]) => 'NT$ ' + value));
      } else if (width === 375 && testInfo.project.use.browserName === 'webkit') {
        await capture(page, testInfo, 'wallet-positive-negative-375');
      }
    }
  });
}
