'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect, openApp, openHistory, answerDialogs, fillMeal, save } = require('./helpers/browser-fixture.cjs');
const { longName, past, people, today } = require('./fixtures/data.cjs');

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

test('meal calculator fills only the selected field and recalculates without saving at 375px', async ({ page, api }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openApp(page);
  await page.locator('#total').fill('580');
  await page.locator('#sideDishTotal').fill('20');
  for (const person of ['A', 'S']) await page.locator('#people').getByRole('button', { name: person, exact: true }).click();
  await page.getByRole('button', { name: '個別金額' }).click();
  await page.getByLabel('A 個人主餐').fill('230');
  await page.getByLabel('S 個人主餐').fill('230');
  await page.getByRole('button', { name: '餐費計算機' }).click();
  const panel = page.getByRole('dialog', { name: '餐費計算機' });
  const key = name => panel.getByRole('button', { name, exact: true });
  await noHorizontalOverflow(page, 375);
  await controlsFit(page, 375, ['#mealCalcExpression', '#mealCalcClose', '#mealCalcApplyTotal', '#mealCalcApplySide']);
  await key('使用目前總餐費').click();
  for (const name of ['減', '4', '6', '0']) await key(name).click();
  await expect(panel.getByLabel('算式')).toHaveValue('580-460');
  await expect(page.locator('#sideDishTotal')).toHaveValue('20');
  await key('帶入小菜 $120').click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#mealCalcOpen')).toBeFocused();
  await expect(page.locator('#sideDishTotal')).toHaveValue('120');
  await expect(page.locator('#total')).toHaveValue('580');
  await expect(page.locator('[data-side="A"]')).toHaveText('NT$ 60');
  await expect(page.getByLabel('A 個人主餐')).toHaveValue('230');

  await page.locator('#mealCalcOpen').click();
  for (const name of ['5', '0', '0', '加', '1', '0', '0']) await key(name).click();
  await key('帶入總餐費 $600').click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#mealCalcOpen')).toBeFocused();
  await expect(page.locator('#total')).toHaveValue('600');
  await expect(page.locator('#sideDishTotal')).toHaveValue('120');
  await expect(page.locator('#owedStatus')).toContainText('尚差：NT$ 20');
  expect(api.on('POST', '/rest/v1/dining_records')).toHaveLength(0);
});

test('meal calculator supports correction, clear and Escape without changing the form at 390px', async ({ page, api }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await page.locator('#total').fill('80');
  await page.locator('#sideDishTotal').fill('10');
  const trigger = page.getByRole('button', { name: '餐費計算機' });
  await trigger.click();
  const panel = page.getByRole('dialog', { name: '餐費計算機' });
  const expression = panel.getByLabel('算式');
  await expect(expression).toBeFocused();
  await expression.fill('20+10');
  await expression.press('End');
  await panel.getByRole('button', { name: '刪除一位' }).click();
  await expect(expression).toHaveValue('20+1');
  await expression.press('5');
  await expression.press('Enter');
  await expect(page.locator('#mealCalcResult')).toHaveText('35');
  await panel.getByRole('button', { name: '清除' }).click();
  await expect(expression).toHaveValue('');
  await expect(page.locator('#mealCalcApplyTotal')).toBeDisabled();
  await expression.fill('5+');
  await panel.getByRole('button', { name: '使用目前總餐費' }).click();
  await expect(expression).toHaveValue('5+80');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.locator('#total')).toHaveValue('80');
  await expect(page.locator('#sideDishTotal')).toHaveValue('10');
  expect(api.on('POST', '/rest/v1/dining_records')).toHaveLength(0);
});

test('meal calculator disables invalid amounts and allows exact zero at 430px', async ({ page, api }) => {
  await page.setViewportSize({ width: 430, height: 844 });
  await openApp(page);
  await page.locator('#total').fill('100');
  await page.locator('#sideDishTotal').fill('12');
  await page.getByRole('button', { name: '餐費計算機' }).click();
  const panel = page.getByRole('dialog', { name: '餐費計算機' });
  const expression = panel.getByLabel('算式');
  for (const invalid of ['1-2', '4+', '2.001', '1e3', '90071992547409.92']) {
    await expression.fill(invalid);
    await expect(page.locator('#mealCalcApplyTotal')).toBeDisabled();
    await expect(page.locator('#mealCalcApplySide')).toBeDisabled();
    await expect(panel).toBeVisible();
  }
  await expression.fill('0.10+0.20-0.30');
  await panel.getByRole('button', { name: '帶入小菜 $0' }).click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#mealCalcOpen')).toBeFocused();
  await expect(page.locator('#sideDishTotal')).toHaveValue('0');
  await expect(page.locator('#total')).toHaveValue('100');
  await page.locator('#total').fill('125.50');
  await expect(page.locator('#total')).toHaveValue('125.50');
  expect(api.on('POST', '/rest/v1/dining_records')).toHaveLength(0);
});

test('today heading reflects pending, failed and recovered sync without a separate success banner', async ({ page, api }) => {
  const route = '/rest/v1/dining_records?record_date=eq.' + today + '&select=*&order=meal_time.desc,created_at.desc';
  let respond;
  api.override('GET', route, new Promise(resolve => { respond = resolve; }));
  await page.goto('/');
  const heading = page.locator('#todayHeading');
  const icon = page.locator('#todaySyncIcon');
  const status = page.locator('#todaySyncText');
  try {
    await expect(heading).toHaveAttribute('data-sync', 'pending');
    await expect(icon.locator('svg')).toBeVisible();
    await expect(icon.locator('.wifi-slash')).toBeHidden();
    await expect(page.locator('#todaySyncMarker')).toHaveText('↻');
    await expect(status).toHaveText('今日資料同步中');
    await expect(heading).toHaveCSS('background-color', 'rgb(254, 243, 199)');
    await expect(page.locator('#cloudStatus')).toHaveCount(0);
  } finally {
    respond({ status: 503, json: { message: '合成同步異常' } });
  }
  await expect(heading).toHaveAttribute('data-sync', 'error');
  await expect(icon.locator('.wifi-slash')).toBeHidden();
  await expect(page.locator('#todaySyncMarker')).toHaveText('!');
  await expect(status).toHaveText('服務有回應，今日資料同步失敗');
  await expect(heading).toHaveCSS('background-color', 'rgb(254, 226, 226)');
  await expect(page.locator('#todayRecords .err')).toContainText('合成同步異常');
  await page.locator('#navWallet').click();
  await expect(page.locator('#navWallet')).toHaveCSS('background-color', 'rgb(219, 234, 254)');
  await page.locator('#walletNav').getByRole('button', { name: '今日用餐' }).click();
  await expect(heading).toHaveAttribute('data-sync', 'ok');
  await expect(icon.locator('.wifi-slash')).toBeHidden();
  await expect(page.locator('#todaySyncMarker')).toBeEmpty();
  await expect(status).toHaveText('今日資料已同步');
  await expect(heading).toHaveCSS('background-color', 'rgb(220, 252, 231)');
  await expect(page.locator('#todayRecords')).toContainText('合成今日餐');
  const goBack = () => page.locator('#walletNav').getByRole('button', { name: '今日用餐' }).click();
  await page.locator('#navWallet').click();
  await page.route(url => url.pathname === '/rest/v1/dining_records' &&
    url.searchParams.get('record_date') === 'eq.' + today, route => route.abort('failed'), { times: 1 });
  await goBack();
  await expect(heading).toHaveAttribute('data-sync', 'offline');
  await expect(icon.locator('.wifi-slash')).toBeVisible();
  await expect(page.locator('#todaySyncMarker')).toBeEmpty();
  await expect(status).toHaveText('無法連線至服務，今日資料未同步');
  await expect(heading).toHaveCSS('background-color', 'rgb(254, 226, 226)');
  await expect(page.locator('#todayRecords .err')).toContainText('載入失敗');
  await page.locator('#navWallet').click();
  await goBack();
  await expect(heading).toHaveAttribute('data-sync', 'ok');
});

test('today sync recovery does not erase a save warning or hide a failed save', async ({ page, api }) => {
  const path = '/rest/v1/dining_records';
  await openApp(page);
  await fillMeal(page);
  api.override('POST', path, { status: 503, json: { message: '合成儲存失敗' } });
  const [failure] = await answerDialogs(page, () => save(page), [true]);
  expect(failure).toContain('合成儲存失敗');
  await expect(page.locator('#total')).toHaveValue('100');
  api.override('POST', path, { status: 400, json: { message: 'settlement_status missing' } });
  await answerDialogs(page, () => save(page), [true]);
  await expect(page.locator('#todayHeading')).toHaveAttribute('data-sync', 'ok');
  await expect(page.locator('#mealSaveNotice')).toBeVisible();
  await expect(page.locator('#mealSaveNotice')).toContainText('已保存結清明細');
  expect(api.on('POST', path)).toHaveLength(3);
  expect(api.on('POST', path).at(-1).body).not.toHaveProperty('settlement_status');
});

for (const width of [375, 390, 430]) {
  test('mobile layout at ' + width + 'px keeps forms, history and wallets usable', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page);
    expect(version).toBeTruthy();
    await expect(page.locator('h1 .version')).toHaveText(version);
    await expect(page.locator('#navWallet')).toHaveAccessibleName('錢包管理');
    await expect(page.locator('#navHistory')).toHaveAccessibleName('歷史紀錄');
    await expect(page.getByRole('heading', { name: '今日用餐' })).toHaveAttribute('aria-current', 'page');
    await controlsFit(page, width, ['#navWallet', '#navHistory', '#todayHeading', '.today-location button:first-child', '#nearbySearchButton']);
    const title = page.getByRole('heading', { name: '今日用餐' });
    const [titleBox, navBox] = await Promise.all([title.boundingBox(), page.locator('#navWallet').boundingBox()]);
    expect(titleBox.x).toBeCloseTo(navBox.x, 0);
    expect(titleBox.width).toBeCloseTo(navBox.width, 0);
    expect(titleBox.height).toBeCloseTo(navBox.height, 0);
    const padding = control => control.evaluate(element => getComputedStyle(element).padding);
    expect(await padding(title)).toBe(await padding(page.locator('#navWallet')));
    await expect(title).toHaveCSS('box-shadow', 'none');
    const [iconBox, titleTextBox] = await Promise.all([
      page.locator('#todaySyncIcon svg').boundingBox(), title.getByText('今日用餐', { exact: true }).boundingBox(),
    ]);
    expect(iconBox.x + iconBox.width).toBeLessThan(titleTextBox.x);

    const restaurant = page.getByRole('textbox', { name: '餐廳' });
    const favorite = page.getByRole('button', { name: '常用地點', exact: true });
    const [restaurantBox, favoriteBox] = await Promise.all([restaurant.boundingBox(), favorite.boundingBox()]);
    expect(favoriteBox.x).toBeGreaterThan(restaurantBox.x + restaurantBox.width);
    expect(favoriteBox.y + favoriteBox.height / 2).toBeCloseTo(restaurantBox.y + restaurantBox.height / 2, 0);
    expect(favoriteBox.width).toBeGreaterThanOrEqual(44);
    expect(favoriteBox.height).toBeGreaterThanOrEqual(44);
    await restaurant.fill('合成手動餐廳');
    await favorite.click();
    await expect(page.locator('#favoriteArea')).toBeVisible();
    await favorite.click();
    await expect(page.locator('#favoriteArea')).toBeHidden();
    await expect(restaurant).toHaveValue('合成手動餐廳');

    await expect(page.locator('#date')).toHaveAttribute('type', 'date');
    await expect(page.locator('#time')).toHaveAttribute('type', 'time');
    await expect(page.locator('#people button')).toHaveCount(5);
    const peopleRow = page.locator('#people button');
    const calculator = page.getByRole('button', { name: '餐費計算機' });
    const boxes = await Promise.all([...await peopleRow.all(), calculator].map(control => control.boundingBox()));
    for (const [index, box] of boxes.entries()) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y).toBeCloseTo(boxes[0].y, 0);
      if (index > 0) expect(box.x).toBeGreaterThan(boxes[index - 1].x + boxes[index - 1].width);
    }
    await controlsFit(page, width, ['#mealCalcOpen', '.restaurant-row .icon-btn']);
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
    await expect(page.locator('#navHistory')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#navHistory')).toHaveCSS('background-color', 'rgb(219, 234, 254)');
    await controlsFit(page, width, ['#historyNav button:first-child', '#historyNav button:last-child']);
    const settled = page.locator('#historyRecords .record').filter({ hasText: '合成已結清' })
      .locator('.settled-transfer');
    await expect(settled).toContainText('已結清｜現金｜');
    expect((await settled.boundingBox()).height, 'compact settled row').toBeLessThanOrEqual(72);
    await controlsFit(page, width, ['#historySearch', '#historySection [data-filter="pending"]']);
    await noHorizontalOverflow(page, width);
    if (width === 390 && testInfo.project.use.browserName === 'webkit') await capture(page, testInfo, 'history-390');

    await page.getByRole('button', { name: /鎖定歷史/ }).click();
    await page.locator('#navWallet').click();
    await expect(page.locator('#navWallet')).toHaveAttribute('aria-current', 'page');
    await controlsFit(page, width, ['#walletNav button:first-child', '#walletNav button:last-child']);
    await expect(page.locator('#walletManager .wallet-person')).toHaveCount(5);
    await expect(page.locator('#walletManager .wallet-negative')).toContainText('-12.5');
    await page.getByRole('button', { name: /登入管理/ }).click();
    await controlsFit(page, width, ['#historyPassword', '#loginSubmit']);
    await noHorizontalOverflow(page, width);
    await page.locator('#modal').getByRole('button', { name: '取消' }).click();
    if (width === 390 && testInfo.project.use.browserName === 'webkit') await capture(page, testInfo, 'wallet-390');
  });

  test('favorite picker and management keep the meal draft at ' + width + 'px', async ({ page, api }) => {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page);
    await fillMeal(page, { name: '合成手打餐廳', total: '580', sideDish: '20' });
    await page.getByRole('button', { name: '常用地點', exact: true }).click();
    const input = page.getByRole('textbox', { name: '共用地點名稱' });
    const add = page.getByRole('button', { name: '新增共用地點' });
    const [inputBox, addBox] = await Promise.all([input.boundingBox(), add.boundingBox()]);
    expect(inputBox.x + inputBox.width).toBeLessThan(addBox.x);
    expect(inputBox.y + inputBox.height / 2).toBeCloseTo(addBox.y + addBox.height / 2, 0);
    expect(addBox.height).toBeGreaterThanOrEqual(44);
    await input.fill('   ');
    await add.click();
    await expect(page.locator('#favoriteStatus')).toContainText('請輸入 1 至 80 字');
    const favorites = page.locator('#sharedFavoriteRows');
    const names = ['合成地點甲', 'SyntheticFavorite'.repeat(4), '合成地點丙'];
    for (const name of names) {
      await input.fill(name);
      await add.click();
      await expect(favorites.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(input).toBeEmpty();
    await expect(page.locator('#modal')).toBeHidden();
    expect(api.on('POST', '/rest/v1/rpc/dining_add_favorite')).toHaveLength(3);
    const choices = names.map(name => favorites.getByRole('button', { name, exact: true }));
    const [left, right, last] = await Promise.all(choices.map(choice => choice.boundingBox()));
    expect(left.y - (addBox.y + addBox.height)).toBeGreaterThanOrEqual(8);
    expect(left.y).toBeCloseTo(right.y, 0);
    expect(left.width).toBeCloseTo(right.width, 0);
    expect(left.width).toBeCloseTo(last.width, 0);
    expect(left.x + left.width).toBeLessThan(right.x);
    expect(last.x).toBeCloseTo(left.x, 0);
    expect(last.y).toBeGreaterThan(left.y + left.height);
    for (const box of [left, right, last]) expect(box.height).toBeGreaterThanOrEqual(44);
    await visibleTextFits(choices[1], 'button', { wraps: true });
    await noHorizontalOverflow(page, width);
    await choices[1].click();
    await expect(page.locator('#restaurant')).toHaveValue(names[1]);
    const manage = page.getByRole('button', { name: '管理常用地點' });
    await manage.click();
    await expect(page.getByRole('heading', { name: '管理常用地點' })).toBeFocused();
    await expect(page.locator('#todaySection')).toBeHidden();
    const managerInput = page.locator('#managedFavoriteName');
    await managerInput.fill('合成管理頁新增');
    await page.getByRole('button', { name: '新增共用地點' }).click();
    await expect(managerInput).toBeEmpty();
    await expect(page.locator('#managedSharedFavorites')).toContainText('合成管理頁新增');
    await expect(page.locator('#modal')).toBeHidden();
    const row = page.locator('#managedSharedFavorites .favorite-item').filter({ hasText: names[1] });
    await visibleTextFits(row.locator('.name'), '.name', { wraps: true });
    const disclosure = row.getByRole('button', { name: names[1], exact: true });
    const managed = page.locator('#managedSharedFavorites');
    const alternative = managed.getByRole('button', { name: names[0], exact: true });
    await expect(managed.locator('[aria-expanded="true"]')).toHaveCount(0);
    await expect(managed.getByRole('button', { name: '改名' })).toHaveCount(0);
    expect((await disclosure.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await disclosure.press('Space');
    await expect(disclosure).toHaveAttribute('aria-expanded','true');
    const detailsId = await disclosure.getAttribute('aria-controls');
    await expect(row.locator('#' + detailsId)).toBeVisible();
    await alternative.click();
    await expect(disclosure).toHaveAttribute('aria-expanded','false');
    await expect(alternative).toHaveAttribute('aria-expanded','true');
    await alternative.click();
    await expect(managed.locator('[aria-expanded="true"]')).toHaveCount(0);
    await disclosure.click();
    const groups = row.locator('.favorite-order-actions');
    await expect(groups).toHaveCount(2);
    await expect(groups.first().getByRole('button')).toHaveText(['上移','下移']);
    await expect(groups.last().getByRole('button')).toHaveText(['改名','刪除']);
    await expect(groups.last()).toHaveCSS('border-top-width','1px');
    for (const control of await groups.getByRole('button').all()) {
      const box = await control.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await noHorizontalOverflow(page, width);
    for (const name of ['改名', '刪除']) {
      await row.getByRole('button', { name, exact: true }).click();
      await expect(page.locator('#modal')).toBeVisible();
      await page.locator('#modal').getByRole('button', { name: '取消' }).click();
      await expect(disclosure).toBeFocused();
    }
    expect(api.on('POST', '/rest/v1/rpc/dining_rename_favorite')).toHaveLength(0);
    expect(api.on('POST', '/rest/v1/rpc/dining_delete_favorite')).toHaveLength(0);
    await page.getByRole('button', { name: '返回今日用餐' }).click();
    await expect(manage).toBeFocused();
    await expect(page.locator('#restaurant')).toHaveValue(names[1]);
    await expect(page.locator('#total')).toHaveValue('580');
    await expect(page.locator('#sideDishTotal')).toHaveValue('20');
    expect(api.on('POST', '/rest/v1/dining_records')).toHaveLength(0);
  });
}

test('unbroken synthetic restaurant name wraps in a 375px record', async ({ page, api }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  api.data.records[0].restaurant = longName;
  await page.goto('/');
  const title = page.locator('#todayRecords .record-name');
  await expect(title).toHaveText(longName);
  await noHorizontalOverflow(page, 375);
  await controlsFit(page, 375, ['#todayRecords .record-name']);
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
      api.data.records.push({ ...template, id: 40 + index, restaurant: name, record_date: past, history_revision: 0 });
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
        if (section === '#historyRecords') {
          const edit = card.getByRole('button', { name: '編輯紀錄' });
          const remove = card.getByRole('button', { name: '刪除此筆紀錄' });
          const [editIcon, removeIcon] = await Promise.all([edit.locator('svg').boundingBox(), remove.locator('svg').boundingBox()]);
          expect(editIcon.width).toBe(20);
          expect(editIcon.height).toBe(20);
          expect(removeIcon.width).toBe(editIcon.width);
          expect(removeIcon.height).toBe(editIcon.height);
          const total = card.locator('.record-total');
          await expect(total).toContainText('總餐費：');
          await visibleTextFits(total, '.record-total');
          const [cardBox, titleBox, editBox, removeBox, totalBox] = await Promise.all(
            [card, title, edit, remove, total].map(locator => locator.boundingBox()));
          for (const action of [editBox, removeBox]) {
            expect(action.width).toBeGreaterThanOrEqual(44);
            expect(action.height).toBeGreaterThanOrEqual(44);
            expect(action.x + action.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
          }
          expect(editBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width + 4);
          expect(editBox.y).toBeCloseTo(titleBox.y, 0);
          expect(removeBox.y - (editBox.y + editBox.height)).toBeGreaterThanOrEqual(8);
          expect(removeBox.x).toBeCloseTo(editBox.x, 0);
          expect(removeBox.width).toBeCloseTo(editBox.width, 0);
          expect(removeBox.x).toBeGreaterThan(totalBox.x + totalBox.width);
          expect(removeBox.y + removeBox.height / 2).toBeCloseTo(totalBox.y + totalBox.height / 2, 0);
        }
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
        await page.locator('#navWallet').click();
        await expect(page.locator('#walletManager .wallet-balance')).toHaveText(balances.map(([, value]) => 'NT$ ' + value));
      } else if (width === 375 && testInfo.project.use.browserName === 'webkit') {
        await capture(page, testInfo, 'wallet-positive-negative-375');
      }
    }
  });
}
