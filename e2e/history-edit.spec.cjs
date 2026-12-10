'use strict';
const { test, expect, openApp, openHistory, login, answerDialogs } = require('./helpers/browser-fixture.cjs');
const { rpcPath } = require('./helpers/mock-api.cjs');
const editRoute=rpcPath+'dining_edit_history';

test('favorites login also unlocks history and restaurant edits do not rename the favorite', async ({ page, api }) => {
  const name = '合成部分結清';
  const record = api.data.records.find(row => row.restaurant === name);
  Object.assign(record, { history_revision: 0, history_finance_open: false });
  await openApp(page);
  await page.getByRole('button', { name: '常用地點' }).click();
  await page.locator('#favoriteName').fill(name);
  await page.getByRole('button', { name: '新增共用地點' }).click();
  const favorites = page.locator('#sharedFavoriteRows');
  const pickFavorite = favorites.getByRole('button', { name, exact: true });
  await expect(pickFavorite).toBeVisible();
  await page.getByRole('button', { name: '管理常用地點' }).click();
  await page.locator('#managedSharedFavorites').getByRole('button', { name, exact: true }).click();
  await page.locator('#managedSharedFavorites').getByRole('button', { name: '改名' }).click();
  await expect(page.locator('#loginTitle')).toContainText('解鎖共用地點管理');
  await login(page);
  await expect(page.locator('#modal')).toBeHidden();
  await page.getByRole('button', { name: /歷史紀錄/ }).click();
  const history = page.locator('#historyRecords');
  await history.locator('.record').filter({ hasText: name }).getByRole('button', { name: '編輯紀錄' }).click();
  await expect(page.locator('#modal')).toBeHidden();
  await page.locator('#historyRestaurant').fill('合成歷史名稱已修改');
  await page.getByRole('button', { name: '儲存修改' }).click();
  await expect(history).toContainText('合成歷史名稱已修改');
  expect(api.on('POST', editRoute)).toHaveLength(1);
  expect(api.on('POST', rpcPath + 'dining_rename_favorite')).toHaveLength(0);
  await page.getByRole('button', { name: /今日用餐/ }).click();
  await pickFavorite.click();
  await expect(page.locator('#restaurant')).toHaveValue(name);
});

test('old complete history opens in batches and never hides much older unresolved rows',async({ page,api })=>{
  const original=api.data.records[0];
  for(let i=0;i<12;i++)api.data.records.push({...original,id:200+i,record_date:'2025-12-22',restaurant:'Older complete '+i});
  api.data.records.push({...api.data.records[1],id:350,record_date:'2025-06-01',restaurant:'Overdue synthetic'});
  await openApp(page);
  await openHistory(page);
  const history=page.locator('#historyRecords');
  const old=history.locator('.record').filter({hasText:'Older complete'});
  const more=history.getByRole('button',{name:'往前查詢紀錄…'});
  await expect(history).toContainText('Overdue synthetic');
  await expect(old).toHaveCount(0);
  for(const count of [5,10,12]){
    await more.click();
    await expect(old).toHaveCount(count);
    await expect(old.first()).toContainText('Older complete 11');
    await expect(history).toContainText('Overdue synthetic');
  }
  await expect(more).toHaveCount(0);
  await page.locator('#historySearch').fill('2025-12');
  await expect(history.locator('.record')).toHaveCount(12);
});

test('a partly settled record edits text and private notes while retaining terms',async({page,api})=>{
  const row=api.data.records.find(record=>record.id===3);
  row.history_revision=0;row.history_finance_open=false;
  const oldTransfers=structuredClone(row.transfers);
  await openApp(page);
  await openHistory(page);
  const card=page.locator('#historyRecords .record').filter({hasText:'合成部分結清'});
  await card.getByRole('button',{name:'編輯紀錄'}).click();
  await expect(page.locator('#historyFinanceLocked')).toBeVisible();
  await expect(page.locator('#historyFinanceFields')).toBeHidden();
  await page.locator('#historyRestaurant').fill('合成文字 <b>');
  await page.locator('#historyNote').fill('合成私有備註');
  await page.getByRole('button',{name:'儲存修改'}).click();
  const updated=page.locator('#historyRecords .record').filter({hasText:'合成文字 <b>'});
  await expect(updated).toBeVisible();
  const request=api.on('POST',editRoute)[0].body;
  expect(request).toEqual({p_id:3,p_revision:0,p_restaurant:'合成文字 <b>',p_note:'合成私有備註'});
  expect(row.transfers).toEqual(oldTransfers);
  await updated.getByRole('button',{name:'編輯紀錄'}).click();
  await expect(page.locator('#historyNote')).toHaveValue('合成私有備註');
});

test('financial edit previews transfers, cancels without writing, then uses the new settlement revision',async({page,api},testInfo)=>{
  if(testInfo.project.use.isMobile)await page.setViewportSize({width:375,height:844});
  const row=api.data.records.find(record=>record.id===2);
  Object.assign(row,{history_revision:0,settlement_revision:0,history_finance_open:true,owed:{A:200,S:200},paid:{S:400}});
  await openApp(page);
  await openHistory(page);
  const card=page.locator('#historyRecords .record').filter({hasText:'合成待結清'});
  await card.getByRole('button',{name:'編輯紀錄'}).click();
  await expect(page.locator('#historyNote')).toBeEnabled();
  await page.locator('#historyFinance').check();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.locator('#historyTotal').fill('100');
  await page.locator('#historyDinerE').check();
  const preview=()=>page.getByRole('button',{name:'預覽並確認'}).click();
  const [message]=await answerDialogs(page,preview,[false]);
  expect(message).toContain('A → S：NT$ 34');
  expect(message).toContain('E → S：NT$ 33');
  expect(api.on('POST',editRoute)).toHaveLength(1);
  expect(row.total).toBe(400);
  await expect(page.getByRole('button',{name:'預覽並確認'})).toBeEnabled();
  await answerDialogs(page,preview,[true]);
  await expect(page.locator('#historyEditor')).toBeHidden();
  await expect(card).toContainText('NT$ 100');
  const [read,,write]=api.on('POST',editRoute).map(r=>r.body);
  expect(read.p_preview).toBe(true);
  expect(write.p_finance).toEqual(read.p_finance);
  expect(write.p_confirmed_transfers.map(t=>t.amount)).toEqual([34,33]);
  await card.getByRole('button',{name:'現金',exact:true}).first().click();
  await expect(card).toContainText('已結清｜現金');
  expect(api.on('POST',rpcPath+'dining_cash_at_revision')[0].body).toEqual({
    p_dining_record_id:2,p_transfer_index:0,p_settled:true,p_revision:1,
  });
  expect(api.on('POST',rpcPath+'set_transfer_cash')).toHaveLength(0);
});
