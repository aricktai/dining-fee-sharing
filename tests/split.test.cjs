'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp, dollarsToCents, people } = require('./helpers/load-app.cjs');
const { todayRoute } = require('./helpers/fixtures.cjs');

const averageCases = [
  { count: 1, total: 10.03, expected: [1003] },
  { count: 2, total: 10.03, expected: [503, 500] },
  { count: 3, total: 100, expected: [3400, 3300, 3300] },
  { count: 3, total: 2, expected: [200, 0, 0] },
  { count: 4, total: 1000, expected: [25000, 25000, 25000, 25000] },
  { count: 5, total: 0.01, expected: [1, 0, 0, 0, 0] },
];

for (const { count, total, expected } of averageCases) {
  test('average split: ' + count + ' participant(s) with A bearing the remainder of ' + total, (t) => {
    const app = loadApp(t);
    const sideDish = total === 1000 ? 200 : 0;
    app.configureMeal({ participants: people.slice(0, count).reverse(), total, sideDish });
    const owed = app.read('selectedPeople().map(p => owed[p])').map(dollarsToCents);
    assert.deepEqual(app.read('selectedPeople()'), people.slice(0, count));
    assert.deepEqual(owed, expected);
    assert.equal(owed.reduce((sum, value) => sum + value, 0), dollarsToCents(total));
    if (dollarsToCents(total)%(count*100)) assert.match(app.node('result').innerHTML, /尾差：.*由 A 承擔/);
    else assert.doesNotMatch(app.node('result').innerHTML, /尾差/);
  });
}

test('no participants have no side-dish division, transfers or save request', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: [], total: 10, sideDish: 1 });
  assert.deepEqual(app.read('owingPeople()'), []);
  assert.deepEqual(app.read('calculateTransfers()'), []);
  app.run("setSplit('individual')");
  assert.deepEqual(app.read('sideDishShares()'), {});
  assert.deepEqual(app.read('calculateTransfers()'), []);
  await app.run('saveRecord()');
  assert.match(app.alerts.at(-1), /至少選擇一位/);
});

test('individual inputs start blank and accumulate cents with no side dish', (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['S', 'A'], total: 0.3, sideDish: '' });
  app.run("setSplit('individual')");
  assert.equal(app.node('owedArea').innerHTML.match(/data-meal="[AS]"[^>]+value=""/g)?.length, 2);
  assert.deepEqual(app.read('sideDishShares()'), { A: 0, S: 0 });
  app.run('meals.A = 0.1; meals.S = 0.2; updateIndividualOwed()');
  assert.deepEqual(app.read('[owed.A, owed.S]').map(dollarsToCents), [10, 20]);
  assert.match(app.node('owedStatus').textContent, /已相符/);
  app.input('sideDishTotal', 0);
  assert.deepEqual(app.read('sideDishShares()'), { A: 0, S: 0 });
});

test('individual meals add side-dish cents in fixed member order', (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['P', 'E', 'A'], total: 100.6, sideDish: 100 });
  app.run("setSplit('individual'); meals.A = 0.1; meals.E = 0.2; meals.P = 0.3; updateIndividualOwed()");
  assert.deepEqual(app.read('sideDishShares()'), { A: 3334, E: 3333, P: 3333 });
  const owed = app.read('selectedPeople().map(p => owed[p])').map(dollarsToCents);
  assert.deepEqual(owed, [3344, 3353, 3363]);
  assert.equal(owed.reduce((sum, value) => sum + value, 0), 10060);
  assert.match(app.node('owedStatus').textContent, /已相符/);
});

test('changing participants recomputes side shares and each amount due', (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['J', 'A', 'S', 'E'], total: 1000, sideDish: 200 });
  app.run("setSplit('individual'); meals.A = 180; meals.S = 220; meals.E = 150; meals.J = 250; updateIndividualOwed()");
  assert.deepEqual(app.read('selectedPeople().map(p => owed[p])'), [230, 270, 200, 300]);
  app.run("togglePerson('P')");
  assert.deepEqual(app.read('selectedPeople().map(p => owed[p])'), [220, 260, 190, 290, 40]);
  app.run("togglePerson('P')");
  assert.deepEqual(app.read('selectedPeople().map(p => owed[p])'), [230, 270, 200, 300]);
});

test('individual discrepancies display the correct cents and prevent saving', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'E'], total: 1.02, sideDish: 0.02 });
  app.run("setSplit('individual'); meals.A = 0.40; meals.E = 0.59; updateIndividualOwed()");
  assert.match(app.node('owedStatus').textContent, /尚差：NT\$ 0\.01/);
  await app.run('saveRecord()');
  app.run('meals.A = 0.42; updateIndividualOwed()');
  assert.match(app.node('owedStatus').textContent, /超出：NT\$ 0\.01/);
  await app.run('saveRecord()');
  assert.deepEqual(app.alerts, Array(2).fill('個別應付金額合計必須等於總餐費。'));
});

test('zero-dollar meal can be saved without a transfer', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['J'], total: 0 });
  app.queue(
    { method: 'POST', route: '/rest/v1/dining_records', status: 201 },
    { method: 'GET', route: todayRoute(app), body: [] },
  );
  await app.run('saveRecord()');
  assert.deepEqual(app.requests[0].body.owed, { J: 0 });
  assert.deepEqual(app.requests[0].body.paid, { S: 0 });
  assert.deepEqual(app.requests[0].body.transfers, []);
  assert.equal(app.requests[0].body.settlement_status, 'not_required');
});
