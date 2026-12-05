'use strict';

const { test, expect, openApp, fillMeal, save, answerDialogs } = require('./helpers/browser-fixture.cjs');
const { recordsPath } = require('./helpers/mock-api.cjs');

async function rejected(page, api, message) {
  const form = page.locator('#todaySection input').filter({ visible: true });
  const values = () => form.evaluateAll(inputs => inputs.map(input => input.value));
  const original = await values();
  expect(await answerDialogs(page, () => save(page), [true])).toEqual([message]);
  expect(api.on('POST', recordsPath)).toEqual([]);
  expect(await values()).toEqual(original);
  await expect(page.locator('#people .selected')).toHaveCount(2);
}

test('oversized side dish is rejected, then equality saves', async ({ page, api }) => {
  await openApp(page);
  await fillMeal(page, { sideDish: '110' });
  await rejected(page, api, '小菜金額不可大於總餐費。');
  await page.locator('#sideDishTotal').fill('100');
  await save(page);
  await expect(page.locator('#todayRecords')).toContainText('合成新增餐');
  expect(api.on('POST', recordsPath)[0].body).toMatchObject({ total: 100, side_dish_total: 100 });
});

test('blank side dish and zero total save explicit zero amounts', async ({ page, api }) => {
  await openApp(page);
  await fillMeal(page, { total: '0', diners: ['J'] });
  await save(page);
  await expect(page.locator('#todayRecords')).toContainText('合成新增餐');
  expect(api.on('POST', recordsPath)[0].body).toMatchObject({
    total: 0, side_dish_total: 0, owed: { J: 0 }, paid: { S: 0 }, transfers: [],
  });
});

for (const [name, input, message] of [
  ['negative total', '#total', '請輸入正確總餐費。'],
  ['negative side dish', '#sideDishTotal', '請輸入正確小菜金額。'],
]) {
  test(name + ' does not POST', async ({ page, api }) => {
    await openApp(page);
    await fillMeal(page);
    await page.locator(input).fill('-10');
    await rejected(page, api, message);
  });
}

test('negative individual dish is rejected even when amounts balance', async ({ page, api }) => {
  await openApp(page);
  await fillMeal(page);
  await page.getByRole('button', { name: '個別金額' }).click();
  await page.getByLabel('A 個人主餐').fill('-10');
  await page.getByLabel('S 個人主餐').fill('110');
  await rejected(page, api, '個別主餐金額不得為負數，且必須是有效數值。');
});

for (const payer of ['A', 'P']) {
  test('negative multi-pay by ' + payer + ' is rejected even when total matches', async ({ page, api }) => {
    await openApp(page);
    await fillMeal(page);
    await page.getByRole('button', { name: '多人付款' }).click();
    await page.locator('[data-paid="' + payer + '"]').fill('-10');
    await page.locator('[data-paid="S"]').fill('110');
    await expect(page.locator('#paidStatus')).toContainText('已相符');
    await rejected(page, api, '付款金額不得為負數，且必須是有效數值。');
  });
}

for (const [name, mode, input, status, message] of [
  ['individual', '個別金額', '[data-meal="A"]', '#owedStatus', '個別應付金額合計必須等於總餐費。'],
  ['multi-pay', '多人付款', '[data-paid="A"]', '#paidStatus', '多人付款合計必須等於總餐費。'],
]) {
  test(name + ' shortage and excess show a discrepancy and block POST', async ({ page, api }) => {
    await openApp(page);
    await fillMeal(page);
    await page.getByRole('button', { name: mode }).click();
    for (const [amount, label] of [['99.99', '尚差'], ['100.01', '超出']]) {
      await page.locator(input).fill(amount);
      await expect(page.locator(status)).toContainText(label);
      await rejected(page, api, message);
    }
  });
}
