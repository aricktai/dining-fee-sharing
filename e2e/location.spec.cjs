'use strict';

const { test, expect, openApp, answerDialogs } = require('./helpers/browser-fixture.cjs');
const { coordinates, restaurantName } = require('./fixtures/data.cjs');
const { success, overpass } = require('./helpers/mock-api.cjs');

const failure = { status: 504 };
const locate = page => page.getByRole('button', { name: /取得目前位置/ }).click();
const nearby = page => page.getByRole('button', { name: /搜尋附近餐廳|搜尋中/ });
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
  await expect(page.locator('#favoriteArea')).toContainText(restaurantName);
  await page.reload();
  await page.getByRole('button', { name: '常用地點' }).click();
  await page.locator('#favoriteArea').getByRole('button', { name: restaurantName }).click();
  await expect(page.locator('#restaurant')).toHaveValue(restaurantName);
  await answerDialogs(page, () => page.getByRole('button', { name: '刪除常用地點' }).click(), [true]);
  await expect(page.locator('#favoriteArea')).toContainText('目前還沒有常用地點');
  expect(api.overpassRequests().map(request => request.url.href)).toEqual([overpass[0]]);
  expect(api.overpassRequests()[0].body).toContain('around:1200,25.04,121.55');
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
