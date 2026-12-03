'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp, dollarsToCents, people } = require('./helpers/load-app.cjs');

test('single payer defaults to S and lists every fixed member', (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A'], total: 900 });
  assert.match(app.node('paidArea').innerHTML, /<option selected>S<\/option>/);
  assert.equal(app.run('paid.__payer'), 'S');
  assert.deepEqual([...app.node('paidArea').innerHTML.matchAll(/<option\b[^>]*>(.)<\/option>/g)]
    .map((match) => match[1]), people);
  for (const payer of people) {
    app.run('paid.__payer = ' + JSON.stringify(payer) + '; updateResult()');
    const transfers = app.read('calculateTransfers()');
    if (payer === 'A') assert.deepEqual(transfers, []);
    else assert.deepEqual(transfers.map(({ from, to, amount }) => [from, to, amount]), [['A', payer, 900]]);
  }
});

test('multi payer includes all five and shows short, exact and excess amounts', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'E', 'J'], total: 900 });
  app.run("setPay('multi'); paid.S = 600; paid.A = 299.99; updatePaidStatus()");
  assert.deepEqual([...app.node('paidArea').innerHTML.matchAll(/data-paid="(.)"/g)]
    .map((match) => match[1]), people);
  assert.match(app.node('paidStatus').textContent, /尚差：NT\$ 0\.01/);
  await app.run('saveRecord()');
  app.run('paid.A = 300.01; updatePaidStatus()');
  assert.match(app.node('paidStatus').textContent, /超出：NT\$ 0\.01/);
  await app.run('saveRecord()');
  app.run('paid.A = 300; updatePaidStatus()');
  assert.match(app.node('paidStatus').textContent, /已相符/);
  assert.deepEqual(app.alerts, Array(2).fill('多人付款合計必須等於總餐費。'));
});

const transferCases = [
  { name: 'one non-participant payer and three debtors', total: 900,
    participants: ['A', 'E', 'J'], owed: { A: 30000, E: 30000, J: 30000 }, paid: { S: 90000 }, single: true, moved: 90000 },
  { name: 'split payment includes a non-participant and a fully paid diner', total: 900,
    participants: ['A', 'E', 'J'], owed: { A: 30000, E: 30000, J: 30000 }, paid: { S: 60000, A: 30000 }, moved: 60000 },
  { name: 'multiple creditors and debtors with decimal amounts', total: 1.03,
    participants: ['A', 'S', 'E', 'J'], owed: { A: 26, S: 26, E: 26, J: 25 }, paid: { S: 35, P: 68 }, moved: 77 },
  { name: 'individual meals, side dish and split payment', total: 1,
    participants: ['A', 'E', 'J'], owed: { A: 34, E: 33, J: 33 }, paid: { S: 75, E: 25 }, sideDish: 0.01,
    meals: { A: 0.33, E: 0.33, J: 0.33 }, moved: 75 },
  { name: 'everyone already paid their own share', total: 0.3,
    participants: ['A', 'S', 'E'], owed: { A: 10, S: 10, E: 10 }, paid: { A: 10, S: 10, E: 10 }, moved: 0 },
];

for (const scenario of transferCases) {
  test('transfer accounting: ' + scenario.name, (t) => {
    const app = loadApp(t);
    app.configureMeal(scenario);
    if (scenario.meals) {
      app.run("setSplit('individual'); Object.assign(meals, " + JSON.stringify(scenario.meals) + '); updateIndividualOwed()');
    }
    if (!scenario.single) {
      const payments = Object.fromEntries(Object.entries(scenario.paid).map(([person, value]) => [person, value / 100]));
      app.run("setPay('multi'); Object.assign(paid, " + JSON.stringify(payments) + '); updatePaidStatus()');
    }
    const owed = app.read('Object.fromEntries(selectedPeople().map(p => [p, owed[p]]))');
    assert.deepEqual(Object.fromEntries(Object.entries(owed).map(([person, value]) => [person, dollarsToCents(value)])),
      scenario.owed);
    const total = dollarsToCents(scenario.total);
    assert.equal(Object.values(owed).map(dollarsToCents).reduce((sum, value) => sum + value, 0), total);
    assert.equal(Object.values(scenario.paid).reduce((sum, value) => sum + value, 0), total);

    const transfers = app.read('calculateTransfers()');
    const net = Object.fromEntries(people.map((person) => [person, 0]));
    let moved = 0;
    for (const transfer of transfers) {
      const { from, to, amount } = transfer;
      const value = dollarsToCents(amount);
      assert.ok(people.includes(from) && people.includes(to));
      assert.notEqual(from, to);
      assert.ok(value > 0);
      assert.equal(transfer.settled, false);
      assert.equal(transfer.settled_at, null);
      assert.equal(transfer.settlement_method, null);
      net[from] -= value;
      net[to] += value;
      moved += value;
    }
    for (const person of people) {
      assert.equal(net[person], (scenario.paid[person] ?? 0) - (scenario.owed[person] ?? 0), person);
    }
    assert.equal(moved, scenario.moved);
  });
}
