'use strict';

const { test, expect, openApp, fillMeal, save } = require('./helpers/browser-fixture.cjs');
const { recordsPath } = require('./helpers/mock-api.cjs');

test('average meal uses actual inputs, reloads today and resets the form', async ({ page, api }) => {
  await openApp(page);
  await fillMeal(page, { total: '1000', sideDish: '200', diners: ['A', 'S', 'E', 'J', 'P'] });
  await page.locator('#people').getByRole('button', { name: 'P', exact: true }).click();
  await expect(page.locator('#people .selected')).toHaveCount(4);
  await expect(page.getByLabel('付款人')).toHaveValue('S');
  await expect(page.locator('#owedArea')).toContainText('NT$ 250');
  const reload = page.waitForResponse(response => response.url().includes('record_date=eq.') && response.ok());
  await save(page);
  await reload;
  const writes = api.on('POST', recordsPath);
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toMatchObject({
    restaurant: '合成新增餐', total: 1000, side_dish_total: 200, participants: ['A', 'S', 'E', 'J'],
    owed: { A: 250, S: 250, E: 250, J: 250 }, paid: { S: 1000 },
    split_mode: 'average', pay_mode: 'single', settlement_status: 'unsettled',
  });
  await expect(page.locator('#todayRecords')).toContainText('合成新增餐');
  for (const field of ['restaurant', 'total', 'sideDishTotal']) {
    await expect(page.locator('#' + field)).toHaveValue('');
  }
  await expect(page.locator('#people .selected')).toHaveCount(0);
  await expect(page.getByLabel('付款人')).toHaveValue('S');
});

test('individual split and multi-pay include a payer who did not dine', async ({ page, api }) => {
  await openApp(page);
  await fillMeal(page, { total: '100.03', sideDish: '0.03' });
  await page.getByRole('button', { name: '個別金額' }).click();
  const mealA = page.getByLabel('A 個人主餐');
  await expect(mealA).toHaveValue('');
  await mealA.fill('49.75');
  await expect(page.locator('#owedStatus')).toContainText('尚差');
  await page.getByLabel('S 個人主餐').fill('50.25');
  await expect(page.locator('#owedStatus')).toContainText('已相符');
  await page.getByRole('button', { name: '多人付款' }).click();
  await page.locator('[data-paid="E"]').fill('70.01');
  await expect(page.locator('#paidStatus')).toContainText('尚差');
  await page.locator('[data-paid="S"]').fill('30.02');
  await expect(page.locator('#paidStatus')).toContainText('已相符');
  await save(page);
  await expect(page.locator('#todayRecords')).toContainText('合成新增餐');
  expect(api.on('POST', recordsPath)).toHaveLength(1);
  expect(api.on('POST', recordsPath)[0].body).toMatchObject({
    total: 100.03, side_dish_total: 0.03, owed: { A: 49.77, S: 50.26 }, paid: { S: 30.02, E: 70.01 },
    split_mode: 'individual', pay_mode: 'multi', transfers: [
      { from: 'A', to: 'E', amount: 49.77 },
      { from: 'S', to: 'E', amount: 20.24 },
    ],
  });
});

test('single payer can be someone who did not dine', async ({ page, api }) => {
  await openApp(page);
  await fillMeal(page, { diners: ['A'] });
  await expect(page.getByLabel('付款人').locator('option')).toHaveText(['A', 'S', 'E', 'J', 'P']);
  await page.getByLabel('付款人').selectOption('J');
  await save(page);
  await expect(page.locator('#todayRecords')).toContainText('合成新增餐');
  expect(api.on('POST', recordsPath)[0].body).toMatchObject({
    participants: ['A'], owed: { A: 100 }, paid: { J: 100 }, transfers: [{ from: 'A', to: 'J', amount: 100 }],
  });
});

test('single-payer average assigns the precise remainder to A outside the meal', async ({page,api})=>{
  await openApp(page);
  await fillMeal(page,{total:'100.25',diners:['S','E','J']});
  await page.getByLabel('付款人').selectOption('P');
  await expect(page.locator('#result')).toContainText('尾差：NT$ 1.25，由 A 承擔');
  await save(page);
  await expect(page.locator('#todayRecords')).toContainText('A 承擔尾差：NT$ 1.25');
  const payload=api.on('POST',recordsPath)[0].body;
  expect(payload).toMatchObject({total:100.25,paid:{P:100.25},participants:['S','E','J'],owed:{A:1.25,S:33,E:33,J:33}});
  expect(payload.transfers.map(({from,to,amount})=>[from,to,amount])).toEqual([
    ['A','P',1.25],['S','P',33],['E','P',33],['J','P',33],
  ]);
});
