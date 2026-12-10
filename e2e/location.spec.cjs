'use strict';

const { test, expect, openApp, login, fillMeal, save, answerDialogs } = require('./helpers/browser-fixture.cjs');
const { coordinates, restaurantName } = require('./fixtures/data.cjs');
const { success, overpass, favoritesPath, rpcPath, recordsPath } = require('./helpers/mock-api.cjs');

const failure = { status: 504 };
const locate = page => page.getByRole('button', { name: /取得目前位置/ }).click();
const nearby = page => page.getByRole('button', { name: /附近餐廳|搜尋中/ });
const locationStatus = page => page.locator('#locationStatus');

async function allowLocation(context, page) {
  await context.setGeolocation(coordinates);
  await context.grantPermissions(['geolocation']);
  await locate(page);
  await expect(locationStatus(page)).toContainText('25.04000, 121.55000');
}

test('geolocation denial leaves manual restaurant input usable', async ({ page, context, api }) => {
  await context.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_, reject) => reject({ code: 1, message: 'Synthetic permission denied' });
  });
  await openApp(page);
  await locate(page);
  await expect(locationStatus(page)).toContainText('定位失敗：Synthetic permission denied');
  await page.locator('#restaurant').fill('合成手動餐廳');
  await expect(page.locator('#restaurant')).toHaveValue('合成手動餐廳');
  expect(api.overpassRequests()).toHaveLength(0);
});

test('nearby search selects a special-character name and persists then deletes a favorite', async ({ page, context, api }) => {
  await openApp(page);
  await allowLocation(context, page);
  await nearby(page).click();
  const card = page.locator('#nearby .record').filter({ hasText: restaurantName });
  await expect(card).toBeVisible();
  await expect(page.locator('#nearby .record')).toHaveCount(2);
  await expect(card.getByRole('link', { name: 'Google Maps' }))
    .toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=25.04%2C121.55');
  await expect(page.locator('#nearby .record').filter({ hasText: '合成無效座標' }).getByRole('link')).toHaveCount(0);
  await card.getByRole('button', { name: '選取' }).click();
  await expect(page.locator('#restaurant')).toHaveValue(restaurantName);
  await card.getByRole('button', { name: '加入常用地點' }).click();
  await expect(page.locator('#sharedFavoriteRows')).toContainText(restaurantName);
  expect(api.on('POST', rpcPath + 'dining_add_favorite')[0].body).toEqual({ p_name: restaurantName });
  await page.reload();
  await page.getByRole('button', { name: '常用地點' }).click();
  await page.locator('#favoriteArea').getByRole('button', { name: restaurantName }).click();
  await expect(page.locator('#restaurant')).toHaveValue(restaurantName);
  await page.getByRole('button', { name: '管理常用地點' }).click();
  const managed = page.locator('#managedSharedFavorites');
  const disclosure = managed.getByRole('button', { name: restaurantName, exact: true });
  await disclosure.click();
  const remove = managed.getByRole('button', { name: '刪除', exact: true });
  await remove.click();
  await expect(page.locator('#loginTitle')).toContainText('解鎖共用地點管理');
  await page.locator('#modal').getByRole('button', { name: '取消' }).click();
  await expect(disclosure).toBeFocused();
  await expect(page.locator('#favoriteTitle')).toBeVisible();
  expect(api.on('POST', rpcPath + 'dining_delete_favorite')).toHaveLength(0);
  await remove.click();
  await login(page);
  await expect(page.locator('#modal')).toBeHidden();
  expect(api.on('POST', rpcPath + 'dining_delete_favorite')).toHaveLength(0);
  await answerDialogs(page, () => remove.click(), [false]);
  expect(api.on('POST', rpcPath + 'dining_delete_favorite')).toHaveLength(0);
  await answerDialogs(page, () => remove.click(), [true]);
  await expect(managed).toContainText('共用清單目前沒有地點');
  await expect(managed.locator('[aria-expanded="true"]')).toHaveCount(0);
  await page.getByRole('button', { name: '返回今日用餐' }).click();
  await expect(page.locator('#sharedFavoriteRows')).toContainText('共用清單目前沒有地點');
  await expect(page.locator('#restaurant')).toHaveValue(restaurantName);
  expect(api.overpassRequests().map(request => request.url.href)).toEqual([overpass[0]]);
  expect(api.overpassRequests()[0].body).toContain('around:1200,25.04,121.55');
});

test('shared names are public, legacy places are private until chosen, and changes reuse the login', async ({ page, context, api }) => {
  await context.addInitScript(() => localStorage.setItem('dining_record_favorites_v1',
    JSON.stringify([{ name: '合成本機私藏', lat: 12, lng: 34 }])));
  await openApp(page);
  await page.getByRole('button', { name: '常用地點' }).click();
  await expect(page.locator('#localFavoriteRows')).toContainText('合成本機私藏');
  expect(api.on('POST', rpcPath + 'dining_add_favorite')).toHaveLength(0);
  await page.locator('#favoriteName').fill('合成手打 <餐廳>');
  await page.getByRole('button', { name: '新增共用地點' }).click();
  const manual = page.locator('#sharedFavoriteRows').getByRole('button', { name: '合成手打 <餐廳>' });
  await manual.click();
  await expect(page.locator('#restaurant')).toHaveValue('合成手打 <餐廳>');
  await page.getByRole('button', { name: '管理常用地點' }).click();
  const legacy = page.locator('#managedLocalFavorites');
  const shared = page.locator('#managedSharedFavorites');
  const localDisclosure = legacy.getByRole('button', { name: '合成本機私藏', exact: true });
  await expect(localDisclosure).toHaveAttribute('aria-expanded','false');
  await localDisclosure.click();
  await legacy.getByRole('button', { name: '加入共用' }).click();
  await expect(shared).toContainText('合成本機私藏');
  expect(api.on('POST', rpcPath + 'dining_add_favorite').map(r => r.body)).toEqual([
    { p_name: '合成手打 <餐廳>' }, { p_name: '合成本機私藏' },
  ]);
  const disclosure = shared.getByRole('button', { name: '合成手打 <餐廳>', exact: true });
  await disclosure.click();
  await expect(localDisclosure).toHaveAttribute('aria-expanded','false');
  const rename = shared.getByRole('button', { name: '改名' });
  await rename.click();
  await login(page);
  await expect(page.locator('#modal')).toBeHidden();
  const renameCall = rpcPath + 'dining_rename_favorite';
  expect(api.on('POST', renameCall)).toHaveLength(0);
  await answerDialogs(page, () => rename.click(), ['合成本機私藏']);
  await expect(page.locator('#favoriteManageStatus')).toContainText('這個名稱已在共用清單中');
  await expect(disclosure).toHaveAttribute('aria-expanded','true');
  await answerDialogs(page, () => rename.click(), ['合成改名']);
  await expect(shared).toContainText('合成改名');
  await expect(shared.getByRole('button', { name: '合成改名', exact: true })).toHaveAttribute('aria-expanded','true');
  await expect(legacy).toContainText('合成本機私藏');
  await page.getByRole('button', { name: '返回今日用餐' }).click();
  await expect(page.locator('#sharedFavoriteRows').getByRole('button', { name: '合成改名' })).toBeVisible();
  await expect(manual).toHaveCount(0);
  await expect(page.locator('#restaurant')).toHaveValue('合成手打 <餐廳>');
});

test('missing shared favorites migration still lets manual restaurant records save', async ({ page, api }) => {
  api.override('GET', rpcPath + 'dining_list_favorites', { status: 404, json: { message: 'Missing synthetic RPC' } });
  api.override('GET', favoritesPath, { status: 404, json: { message: 'Missing synthetic relation' } });
  await openApp(page);
  await page.getByRole('button', { name: '常用地點' }).click();
  await expect(page.locator('#sharedFavoriteRows')).toContainText('無法載入共用地點');
  await fillMeal(page, { name: '合成手動記餐', total: '100' });
  await save(page);
  expect(api.on('POST', recordsPath)[0].body.restaurant).toBe('合成手動記餐');
  expect(api.on('POST', rpcPath + 'dining_add_favorite')).toHaveLength(0);
});

test('legacy favorites are selectable while candidate shared writes stay disabled', async ({ page, api }) => {
  api.override('GET', rpcPath + 'dining_list_favorites', { status: 404, json: { message: 'Missing synthetic RPC' } });
  api.override('GET', favoritesPath, success([{ name: '合成舊版地點' }]));
  await openApp(page);
  await page.getByRole('button', { name: '常用地點', exact: true }).click();
  const area = page.locator('#favoriteArea');
  await expect(area).toContainText('目前僅能選取');
  await area.getByRole('button', { name: '合成舊版地點' }).click();
  await expect(page.locator('#restaurant')).toHaveValue('合成舊版地點');
  await expect(area.getByRole('button', { name: '新增共用地點' })).toBeDisabled();
  await area.getByRole('button', { name: '管理常用地點' }).click();
  const management = page.locator('#favoriteSection');
  await management.getByRole('button', { name: '合成舊版地點', exact: true }).click();
  for (const name of ['上移', '下移', '改名', '刪除', '新增共用地點']) {
    await expect(management.getByRole('button', { name, exact: true })).toBeDisabled();
  }
  expect(api.on('POST', rpcPath + 'dining_move_favorite')).toHaveLength(0);
  expect(api.on('POST', rpcPath + 'dining_add_favorite')).toHaveLength(0);
});

test('shared order needs unlock, survives reload and refreshes a stale move', async ({ page, api }) => {
  await openApp(page);
  await page.getByRole('button', { name: '常用地點', exact: true }).click();
  await page.locator('#favoriteName').fill('合成快選草稿');
  await page.getByRole('button', { name: '管理常用地點' }).click();
  const managed = page.locator('#managedSharedFavorites');
  const move = rpcPath + 'dining_move_favorite';
  const input = page.locator('#managedFavoriteName');
  for (const name of ['Zulu fixture', 'Alpha fixture', 'Beta fixture']) {
    await input.fill(name);
    await page.getByRole('button', { name: '新增共用地點' }).click();
    await expect(managed).toContainText(name);
    await expect(input).toBeEmpty();
  }
  const row = name => managed.locator('.favorite-item').filter({ hasText: name });
  const toggle = name => row(name).getByRole('button', { name, exact: true });
  const up = name => row(name).getByRole('button', { name: '上移' });
  const down = name => row(name).getByRole('button', { name: '下移' });
  await toggle('Zulu fixture').click();
  await expect(up('Zulu fixture')).toBeDisabled();
  await toggle('Beta fixture').click();
  await expect(down('Beta fixture')).toBeDisabled();
  await toggle('Alpha fixture').click();
  await up('Alpha fixture').click();
  await expect(page.locator('#modal')).toBeVisible();
  expect(api.on('POST', move)).toHaveLength(0);
  await login(page);
  await expect(page.locator('#modal')).toBeHidden();
  expect(api.on('POST', move)).toHaveLength(0);
  await up('Alpha fixture').click();
  await expect(managed.locator('.name')).toHaveText(['Alpha fixture','Zulu fixture','Beta fixture']);
  await expect(toggle('Alpha fixture')).toHaveAttribute('aria-expanded','true');
  expect(api.on('POST', move)[0].body).toEqual({ p_current: 'Alpha fixture', p_direction: -1, p_expected_revision: '3' });
  await down('Alpha fixture').click();
  await expect(managed.locator('.name')).toHaveText(['Zulu fixture','Alpha fixture','Beta fixture']);
  await expect(down('Alpha fixture')).toBeEnabled();
  await down('Alpha fixture').press('Enter');
  await expect(managed.locator('.name')).toHaveText(['Zulu fixture','Beta fixture','Alpha fixture']);
  await expect(toggle('Alpha fixture')).toBeFocused();
  let rejectMove;
  api.override('POST', move, new Promise(resolve => { rejectMove = resolve; }));
  await up('Alpha fixture').click();
  await expect(page.locator('#favoriteManageStatus')).toContainText('處理中');
  await toggle('Beta fixture').click();
  rejectMove({ status: 409, json: { message: 'DINING_FAVORITE_STALE' } });
  await expect(page.locator('#favoriteManageStatus')).toContainText('共用清單已變更');
  await expect(managed.locator('.name')).toHaveText(['Zulu fixture','Beta fixture','Alpha fixture']);
  await expect(toggle('Beta fixture')).toHaveAttribute('aria-expanded','true');
  await expect(toggle('Alpha fixture')).toHaveAttribute('aria-expanded','false');
  expect(api.on('POST', move).map(request => request.body.p_current)).toEqual(Array(4).fill('Alpha fixture'));
  await page.getByRole('button', { name: '返回今日用餐' }).click();
  await expect(page.locator('#favoriteName')).toHaveValue('合成快選草稿');
  const names = page.locator('#sharedFavoriteRows button');
  await expect(names).toHaveText(['Zulu fixture','Beta fixture','Alpha fixture']);
  await page.reload();
  await page.getByRole('button', { name: '常用地點', exact: true }).click();
  await expect(names).toHaveText(['Zulu fixture','Beta fixture','Alpha fixture']);
  expect(api.on('POST', recordsPath)).toHaveLength(0);
});

for (const [name, build, calls, result] of [
  ['primary HTTP 504 falls back to the second endpoint', elements => [failure, success({ elements })], 2, restaurantName],
  ['invalid JSON and malformed data fall back to the third endpoint',
    elements => [{ body: '{invalid' }, success({ invalid: true }), success({ elements })], 3, restaurantName],
  ['all three endpoints fail and retain the location', () => [failure, failure, failure], 3, '目前較忙碌'],
  ['HTTP 400 stops without unnecessary fallback', () => [{ status: 400 }], 1, '搜尋設定有誤'],
]) {
  test(name, async ({ page, api, context }) => {
    await openApp(page);
    await allowLocation(context, page);
    api.overpass(...build(api.data.elements));
    await nearby(page).click();
    await expect(page.locator('#nearby')).toContainText(result);
    await expect(nearby(page)).toBeEnabled();
    expect(api.overpassRequests().map(request => request.url.href)).toEqual(overpass.slice(0, calls));
    await expect(locationStatus(page)).toContainText('25.04000, 121.55000');
  });
}

test('search stays disabled in flight and releases the button after one request', async ({ page, api, context }) => {
  await openApp(page);
  await allowLocation(context, page);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  api.overpass(waiting);
  try {
    await nearby(page).click();
    await expect(nearby(page)).toBeDisabled();
    await expect(nearby(page)).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => api.overpassRequests().length).toBe(1);
    await nearby(page).dispatchEvent('click');
    expect(api.overpassRequests()).toHaveLength(1);
  } finally {
    release(success({ elements: [] }));
  }
  await expect(page.locator('#nearby')).toContainText('找不到附近餐廳');
  await expect(nearby(page)).toBeEnabled();
  await expect(nearby(page)).not.toHaveAttribute('aria-busy');
});
