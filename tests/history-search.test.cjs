'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');

const record = {
  restaurant: 'Elsewhere 合成餐廳',
  record_date: '2026-01-14',
  meal_time: '18:45',
  participants: ['A'],
  paid: { S: '100.50', E: 0 },
  transfers: [{ from: 'J', to: 'P', amount: 25 }],
};

function matches(app, input, row = record) {
  return app.run('matchesHistorySearch(' + JSON.stringify(row) + ', ' + JSON.stringify(input) + ')');
}

for (const [member, expected, reason] of [
  ['A', true, 'participant'],
  ['S', true, 'non-participant payer with a numeric string'],
  ['E', false, 'zero payer and restaurant letter only'],
  ['J', true, 'transfer sender'],
  ['P', true, 'transfer receiver'],
]) {
  test('history member search for ' + member + ' checks ' + reason, (t) => {
    const app = loadApp(t);
    assert.equal(matches(app, member), expected);
    assert.equal(matches(app, '  ' + member.toLowerCase() + '  '), expected);
  });
}

test('history member search accepts finite nonzero payments and ignores invalid or zero legacy amounts', (t) => {
  const app = loadApp(t);
  for (const paid of [{ E: -10 }, { E: 0.01 }, { E: '0.01' }]) {
    assert.equal(matches(app, 'e', { paid }), true);
  }
  for (const paid of [null, { E: '0.00' }, { E: '' }, { E: 'Infinity' }, { E: 'bad' }, { E: true }, { E: [1] }]) {
    assert.equal(matches(app, 'E', { paid }), false);
  }
});

test('history free-text search matches only restaurant, date and time, ignoring case and spaces', (t) => {
  const app = loadApp(t);
  for (const input of ['  ELSEWHERE ', '合成餐廳', '2026-01-14', '18:45', '  ']) {
    assert.equal(matches(app, input), true, input);
  }
  for (const input of ['restaurant', 'record_date', 'participants', 'paid', 'transfers', 'settled', '100.50', 'no result']) {
    assert.equal(matches(app, input), false, input);
  }
});

test('history matching and rendering tolerate missing or incomplete legacy fields', (t) => {
  const app = loadApp(t);
  const legacy = { id: 7, restaurant: '合成舊餐廳', participants: ['E'] };
  assert.equal(matches(app, ' e ', legacy), true);
  assert.equal(matches(app, 'A', legacy), false);
  assert.equal(matches(app, '舊餐廳', legacy), true);
  const partial = { ...legacy, participants: null, transfers: [null, {}, { to: 'E' }] };
  assert.equal(matches(app, 'E', partial), true);
  assert.equal(matches(app, 'A', partial), false);
  const cards = app.run('[' + [legacy, partial].map(row => 'recordText(' + JSON.stringify(row) + ', true)').join(',') + ']');
  assert.match(cards[0], /合成舊餐廳/);
  assert.match(cards[1], /未記錄/);
});
