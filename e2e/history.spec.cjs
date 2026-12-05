'use strict';

const { test, expect, openApp, openHistory, login, fillMeal, save, answerDialogs } = require('./helpers/browser-fixture.cjs');
const { recordsPath, authPath, denied } = require('./helpers/mock-api.cjs');
const { past, token } = require('./fixtures/data.cjs');

const historyButton = page => page.getByRole('button', { name: /歷史紀錄/ });
const historyRecords = page => page.locator('#historyRecords');
const filter = (page, name) => page.getByRole('group', { name: '結清狀態篩選' })
  .getByRole('button', { name, exact: true });

test('history requires login, handles wrong password, searches restaurants and locks', async ({ page, api }) => {
  await openApp(page);
  await historyButton(page).click();
  await expect(page.locator('#modal')).toBeVisible();
  await login(page, 'incorrect-synthetic-password');
  await expect(page.locator('#loginMsg')).toContainText('合成密碼錯誤');
  await expect(page.locator('#historySection')).toBeHidden();
  await login(page);
  await expect(historyRecords(page)).toContainText('合成待結清');
  await page.locator('#historySearch').fill('合成部分');
  await expect(historyRecords(page).locator('.record')).toHaveCount(1);
  await expect(historyRecords(page)).toContainText('合成部分結清');
  await page.getByRole('button', { name: /鎖定歷史/ }).click();
  await expect(page.locator('#todaySection')).toBeVisible();
  await historyButton(page).click();
  await expect(page.locator('#modal')).toBeVisible();
  expect(api.on('POST', authPath)).toHaveLength(2);
});

test('history participant search matches records containing that member', async ({ page, api }, testInfo) => {
  api.data.records[3].restaurant = 'Elsewhere Café';
  await openApp(page);
  await openHistory(page);
  await page.locator('#historySearch').fill('E');
  await expect(historyRecords(page)).toContainText('合成部分結清');
  // Only this fixture has E as a participant. Matches in JSON field names
  // are unrelated to the user-entered search and must not produce results.
  await expect(historyRecords(page).locator('.record > b:first-child')).toHaveText(['合成部分結清'], { timeout: 1500 });
  await page.locator('#historySearch').fill('  e  ');
  await expect(historyRecords(page).locator('.record > b:first-child')).toHaveText(['合成部分結清']);
  if (testInfo.project.use.browserName === 'webkit') {
    const path = testInfo.outputPath('history-search-e.png');
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach('history-search-e', { path, contentType: 'image/png' });
  }
});

test('member and text queries combine with settlement filters', async ({ page }) => {
  await openApp(page);
  await openHistory(page);
  const query = page.locator('#historySearch');
  const titles = historyRecords(page).locator('.record > b:first-child');
  await query.fill(' s ');
  await filter(page, '待結清').click();
  await expect(titles).toHaveText(['合成待結清', '合成部分結清']);
  await filter(page, '已結清').click();
  await expect(titles).toHaveText(['合成今日餐', '合成已結清', '合成舊方式']);
  await query.fill('2026-01-14');
  await expect(titles).toHaveText(['合成已結清', '合成舊方式']);
  await query.fill(' 12:00 ');
  await expect(titles).toHaveCount(3);
  await query.fill('no matching restaurant');
  await expect(historyRecords(page)).toContainText('目前沒有紀錄');
  await query.fill('   ');
  await expect(titles).toHaveCount(3);
  await filter(page, '全部').click();
  await expect(titles).toHaveCount(6);
});

test('history filters keep unknown outside pending/completed and show settled methods', async ({ page }) => {
  await openApp(page);
  await openHistory(page);
  const records = historyRecords(page);
  await expect(records.getByText('合成舊紀錄', { exact: true }).locator('..')).toContainText('未記錄');
  await expect(records.locator('.record').filter({ hasText: '合成舊方式' }).locator('.settled-transfer'))
    .toContainText('已結清｜未記錄｜');
  await expect(records.getByRole('button', { name: '全部以現金結清' })).toHaveCount(0);
  await filter(page, '待結清').click();
  await expect(records.locator('.record > b:first-child')).toHaveText(['合成待結清', '合成部分結清']);
  await filter(page, '已結清').click();
  await expect(records.locator('.record > b:first-child')).toHaveText(['合成今日餐', '合成已結清', '合成舊方式']);
  await filter(page, '全部').click();
  await expect(records.locator('.record')).toHaveCount(6);
  await page.locator('#historySection').getByRole('button', { name: '📅 今日' }).click();
  await expect(page.locator('#todaySection')).toBeVisible();
});

test('record deletion respects cancel and only deletes its confirmed mock record', async ({ page, api }) => {
  await openApp(page);
  await openHistory(page);
  const record = historyRecords(page).locator('.record').filter({ hasText: '合成待結清' });
  const remove = () => record.getByRole('button', { name: /刪除此筆/ }).click();
  await answerDialogs(page, remove, [false]);
  expect(api.on('DELETE', recordsPath)).toHaveLength(0);
  await expect(record).toBeVisible();
  await answerDialogs(page, remove, [true]);
  await expect(record).toHaveCount(0);
  expect(api.on('DELETE', recordsPath).map(request => request.url.search)).toEqual(['?id=eq.2']);
  await expect(historyRecords(page)).toContainText('合成部分結清');
});

test('retroactive login can be canceled without losing the form and can then resume save', async ({ page, api }) => {
  await openApp(page);
  await fillMeal(page, { sideDish: '15' });
  await page.locator('#date').fill(past);
  await save(page);
  await expect(page.locator('#loginTitle')).toContainText('登入後補登');
  await page.locator('#modal').getByRole('button', { name: '取消' }).click();
  await expect(page.locator('#modal')).toBeHidden();
  await expect(page.locator('#restaurant')).toHaveValue('合成新增餐');
  await expect(page.locator('#sideDishTotal')).toHaveValue('15');
  await expect(page.locator('#date')).toHaveValue(past);
  expect(api.on('POST', recordsPath)).toHaveLength(0);
  await save(page);
  await login(page);
  await expect(page.locator('#restaurant')).toHaveValue('');
  expect(api.on('POST', recordsPath)).toHaveLength(1);
  expect(api.on('POST', recordsPath)[0]).toMatchObject({
    authorization: 'Bearer ' + token,
    body: { record_date: past, restaurant: '合成新增餐', total: 100, side_dish_total: 15 },
  });
});

test('expired retroactive session prompts again and resumes with the same payload', async ({ page, api }) => {
  await openApp(page);
  await openHistory(page);
  await page.locator('#historySection').getByRole('button', { name: '📅 今日' }).click();
  await fillMeal(page, { total: '125', sideDish: '5' });
  await page.locator('#date').fill(past);
  api.override('POST', recordsPath, denied);
  await save(page);
  await expect(page.locator('#loginDescription')).toContainText('登入已過期');
  await expect(page.locator('#sideDishTotal')).toHaveValue('5');
  expect(api.on('POST', recordsPath)).toHaveLength(1);
  await login(page);
  await expect(page.locator('#restaurant')).toHaveValue('');
  const writes = api.on('POST', recordsPath);
  expect(writes).toHaveLength(2);
  expect(writes[0].body).toEqual(writes[1].body);
  expect(api.on('POST', authPath)).toHaveLength(2);
});
