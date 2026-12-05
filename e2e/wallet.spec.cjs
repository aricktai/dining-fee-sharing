'use strict';

const { test, expect, openApp, openHistory, login, answerDialogs } = require('./helpers/browser-fixture.cjs');
const { recordsPath, transactionsPath, rpcPath } = require('./helpers/mock-api.cjs');

const changePath = rpcPath + 'wallet_apply_change';
const settlePath = rpcPath + 'settle_transfer_with_wallet';
const reversePath = rpcPath + 'reverse_wallet_settlement';
const summaryChip = (page, person) => page.locator('#walletSummary .wallet-chip')
  .filter({ has: page.getByText(person, { exact: true }) });
const walletCard = (page, person) => page.locator('#walletManager .wallet-person')
  .filter({ has: page.getByText(person, { exact: true }) });
const targetRecord = page => page.locator('#historyRecords .record').filter({ hasText: '合成待結清' });
const walletButton = page => targetRecord(page).getByRole('button', { name: 'A 錢包', exact: true });
const cancel = page => targetRecord(page).getByRole('button', { name: '取消結清', exact: true }).click();
const openManager = page => page.getByRole('button', { name: '錢包管理', exact: true }).click();

test('wallet summary and manager show five balances and require authentication for changes', async ({ page, api }) => {
  await openApp(page);
  await expect(page.locator('#walletSummary .wallet-chip b')).toHaveText(['A', 'S', 'E', 'J', 'P']);
  await expect(summaryChip(page, 'A')).toContainText('150');
  await expect(summaryChip(page, 'E')).toContainText('NT$ 0');
  await expect(summaryChip(page, 'J')).toHaveClass(/wallet-negative/);
  const summary = await page.locator('#walletSummaryCard').boundingBox();
  const today = await page.locator('#todayRecords').boundingBox();
  expect(summary.y + summary.height).toBeLessThan(today.y);
  await openManager(page);
  await expect(walletCard(page, 'J')).toContainText('-12.5');
  const prompts = await answerDialogs(page, () => walletCard(page, 'A').getByRole('button', { name: '儲值' }).click(), [true]);
  expect(prompts[0]).toContain('請先使用「登入管理」');
  expect(api.on('POST', changePath)).toHaveLength(0);
  await page.getByRole('button', { name: /登入管理/ }).click();
  await expect(page.locator('#loginTitle')).toContainText('解鎖錢包管理');
  await login(page);
  await expect(page.locator('#modal')).toBeHidden();
  await walletCard(page, 'A').getByRole('button', { name: '交易明細' }).click();
  await expect(page.locator('#walletHistory')).toContainText('合成初始交易');
  expect(api.on('GET', transactionsPath)[0].url.searchParams.get('limit')).toBe('50');
});

test('wallet settlement previews negative balance then top-up and history show 450', async ({ page, api }) => {
  await openApp(page);
  await openHistory(page);
  await expect(targetRecord(page).getByRole('button', { name: '現金', exact: true })).toBeEnabled();
  const [message] = await answerDialogs(page, () => walletButton(page).click(), [true]);
  expect(message).toContain('本次扣款：NT$ 200');
  expect(message).toContain('扣款後餘額：NT$ -50');
  expect(message).toContain('仍可結清');
  await expect(targetRecord(page).locator('.settled-transfer')).toContainText('已結清｜A 錢包｜');
  expect(api.on('POST', settlePath)[0].body).toEqual({
    p_dining_record_id: 2, p_transfer_index: 0, p_reference_key: 'wallet-settlement:2:0:A:S:20000:0',
  });
  await page.locator('#historySection').getByRole('button', { name: '📅 今日' }).click();
  await expect(summaryChip(page, 'A')).toContainText('-50');
  await expect(summaryChip(page, 'S')).toContainText('75.25');
  await openManager(page);
  await expect(walletCard(page, 'A')).toContainText('-50');
  await answerDialogs(page, () => walletCard(page, 'A').getByRole('button', { name: '儲值' }).click(), ['500']);
  await expect(walletCard(page, 'A')).toContainText('450');
  await expect(page.locator('#walletHistory')).toContainText('+NT$ 500');
  await expect(page.locator('#walletHistory')).toContainText('餘額 NT$ 450');
  await expect(page.locator('#walletHistory')).toContainText('NT$ -200');
  expect(api.on('POST', changePath)[0].body).toMatchObject({ p_person: 'A', p_type: 'topup', p_amount: 500 });
});

test('manual adjustment needs a reason and supports negative amounts', async ({ page, api }) => {
  await openApp(page);
  await openHistory(page);
  await page.locator('#historySection').getByRole('button', { name: '📅 今日' }).click();
  await openManager(page);
  const adjust = () => walletCard(page, 'A').getByRole('button', { name: '調整' }).click();
  const missingReason = await answerDialogs(page, adjust, ['-10', ' ', true]);
  expect(missingReason.at(-1)).toContain('調整必須填寫原因');
  expect(api.on('POST', changePath)).toHaveLength(0);
  await answerDialogs(page, adjust, ['-175.5', '合成盤點']);
  await expect(walletCard(page, 'A')).toContainText('-25.5');
  await expect(page.locator('#walletHistory')).toContainText('合成盤點');
  expect(api.on('POST', changePath)[0].body).toMatchObject({
    p_person: 'A', p_type: 'adjustment', p_amount: -175.5, p_note: '合成盤點',
  });
});

test('cash settlement and cancellation only patch dining records', async ({ page, api }) => {
  await openApp(page);
  await openHistory(page);
  await targetRecord(page).getByRole('button', { name: '現金', exact: true }).click();
  await expect(targetRecord(page).locator('.settled-transfer')).toContainText('已結清｜現金｜');
  await expect(targetRecord(page).locator('.transfer-methods')).toHaveCount(0);
  await answerDialogs(page, () => cancel(page), [true]);
  await expect(walletButton(page)).toBeEnabled();
  expect(api.on('PATCH', recordsPath).map(({ body }) => body.settlement_status)).toEqual(['settled', 'unsettled']);
  expect(api.on('PATCH', recordsPath)[1].body.transfers[0]).toMatchObject({
    settled: false, settled_at: null, settlement_method: null,
  });
  expect(api.requests.filter(({ url }) => url.pathname.startsWith(rpcPath))).toHaveLength(0);
});

test('reversal targets the original wallet transaction and resettlement increments the reference cycle', async ({ page, api }) => {
  await openApp(page);
  await openHistory(page);
  await answerDialogs(page, () => walletButton(page).click(), [true]);
  await expect(targetRecord(page).locator('.settled-transfer')).toBeVisible();
  await answerDialogs(page, () => cancel(page), [true]);
  await expect(walletButton(page)).toBeEnabled();
  expect(api.on('POST', reversePath)[0].body).toEqual({
    p_dining_record_id: 2, p_transfer_index: 0, p_reference_key: 'wallet-reversal:1000',
  });
  await answerDialogs(page, () => walletButton(page).click(), [true]);
  await expect(targetRecord(page).locator('.settled-transfer')).toBeVisible();
  expect(api.on('POST', settlePath).map(({ body }) => body.p_reference_key)).toEqual([
    'wallet-settlement:2:0:A:S:20000:0', 'wallet-settlement:2:0:A:S:20000:1',
  ]);
});

test('in-flight duplicate is suppressed and a failed wallet RPC enables retry', async ({ page, api }) => {
  await openApp(page);
  await openHistory(page);
  let release;
  api.override('POST', settlePath, new Promise(resolve => { release = resolve; }));
  const [confirm, error] = await answerDialogs(page, async () => {
    try {
      await walletButton(page).click();
      const busy = targetRecord(page).getByRole('button', { name: '處理中…', exact: true });
      await expect(busy).toBeDisabled();
      await expect.poll(() => api.on('POST', settlePath).length).toBe(1);
      await busy.dispatchEvent('click');
      expect(api.on('POST', settlePath)).toHaveLength(1);
    } finally {
      release({ status: 503, json: { message: '合成 RPC 失敗' } });
    }
  }, [true, true]);
  expect(confirm).toContain('確認以 A 錢包結清');
  expect(error).toContain('合成 RPC 失敗');
  await expect(walletButton(page)).toBeEnabled();
  await answerDialogs(page, () => walletButton(page).click(), [true]);
  await expect(targetRecord(page).locator('.settled-transfer')).toBeVisible();
  expect(api.on('POST', settlePath)).toHaveLength(2);
  expect(api.on('POST', settlePath)[0].body).toEqual(api.on('POST', settlePath)[1].body);
});
