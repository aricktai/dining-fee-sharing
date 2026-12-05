'use strict';

const people = ['A', 'S', 'E', 'J', 'P'];
const today = '2026-01-15';
const past = '2026-01-14';
const now = '2026-01-15T04:00:00.000Z';
const syntheticPassword = 'phase2b-fixture-password';
const token = 'phase2b-fixture-token';
const coordinates = { latitude: 25.04, longitude: 121.55 };
const restaurantName = '合成餐廳 ＆ Café <測試>';
const longName = 'SyntheticRestaurantWithoutSpaces'.repeat(5) + '合成超長餐廳';

function transfer(fields = {}) {
  return { from: 'A', to: 'S', amount: 200, settled: false, settled_at: null, settlement_method: null, ...fields };
}

function record(id, restaurant, record_date, transfers, fields = {}) {
  return { id, restaurant, record_date, meal_time: '12:00', total: 400, side_dish_total: 0,
    participants: ['A', 'S'], split_mode: 'average', pay_mode: 'single', transfers, ...fields };
}

function createData() {
  return {
    records: [
      record(1, '合成今日餐', today, []),
      record(2, '合成待結清', past, [transfer()]),
      record(3, '合成部分結清', past, [transfer({ from: 'E' }),
        transfer({ from: 'J', settled: true, settlement_method: 'cash', settled_at: now })],
        { participants: ['E', 'J', 'S'] }),
      record(4, '合成已結清', past, [transfer({ from: 'P', settled: true, settlement_method: 'cash', settled_at: now })],
        { participants: ['P', 'S'] }),
      record(5, '合成舊紀錄', past, [{ from: 'J', to: 'P', amount: 12 }], { participants: ['J', 'P'] }),
      record(6, '合成舊方式', past, [{ from: 'P', to: 'S', amount: 8, settled: true, settled_at: now }]),
    ],
    wallets: { A: 150, S: 75.25, E: 0, J: -12.5, P: 0 },
    transactions: [{ id: 20, person: 'A', type: 'topup', amount: 150, balance_after: 150,
      created_at: now, note: '合成初始交易' }],
    elements: [
      { type: 'node', id: 500, lat: coordinates.latitude, lon: coordinates.longitude, tags: { name: restaurantName } },
      { type: 'node', id: 501, lat: 'malformed', lon: coordinates.longitude, tags: { name: '合成無效座標' } },
      { type: 'node', id: 502, lat: coordinates.latitude, lon: coordinates.longitude, tags: {} },
    ],
  };
}

module.exports = { createData, people, today, past, now, syntheticPassword, token, coordinates, restaurantName, longName };
