'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');
const { todayRoute } = require('./helpers/fixtures.cjs');

const recordsRoute = '/rest/v1/dining_records';

function queueSave(app, optional = false) {
  // Either the app rejects the form, or the mock captures exactly what it
  // would have sent before it reloads today's records.
  app.queue(
    { method: 'POST', route: recordsRoute, status: 201, optional },
    { method: 'GET', route: todayRoute(app), body: [], optional },
  );
}

async function expectRejected(app, message) {
  const inputs = ['date', 'time', 'restaurant', 'total', 'sideDishTotal'];
  const values = () => inputs.map((id) => app.node(id).value);
  const state = () => app.run('JSON.stringify({ selected: selectedPeople(), splitMode, payMode, meals, paid })');
  const beforeValues = values();
  const beforeState = state();
  queueSave(app, true);
  await app.run('saveRecord()');
  assert.deepEqual(app.requests.filter(({ method, route }) => method === 'POST' && route === recordsRoute),
    [], 'Invalid dining amounts must be rejected before POST');
  assert.deepEqual(app.alerts, [message]);
  assert.deepEqual(values(), beforeValues);
  assert.equal(state(), beforeState);
}

test('a side-dish subtotal cannot exceed the meal total', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'S'], total: 100, sideDish: 110 });
  await expectRejected(app, '小菜金額不可大於總餐費。');
});

test('a negative payer amount cannot offset another payer at save', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'S'], total: 100 });
  app.run("setPay('multi'); paid.A = -10; paid.S = 110; updatePaidStatus(); updateResult()");
  await expectRejected(app, '付款金額不得為負數，且必須是有效數值。');
});

test('the side-dish upper bound also applies to individual splitting', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'S'], total: 100, sideDish: 110 });
  app.run("setSplit('individual')");
  await expectRejected(app, '小菜金額不可大於總餐費。');
});

for (const field of [
  { label: 'total', id: 'total', message: '請輸入正確總餐費。' },
  { label: 'side dish', id: 'sideDishTotal', message: '請輸入正確小菜金額。' },
  { label: 'individual main dish', selector: '[data-meal="A"]', mode: "setSplit('individual'); meals.S = 110",
    target: 'meals.A', message: '個別主餐金額不得為負數，且必須是有效數值。' },
  { label: 'non-participant payer', selector: '[data-paid="P"]', mode: "setPay('multi'); paid.S = 110",
    target: 'paid.P', message: '付款金額不得為負數，且必須是有效數值。' },
]) {
  for (const value of [-10, NaN, Infinity]) {
    test(field.label + ' rejects ' + value + ' before saving', async (t) => {
      const app = loadApp(t);
      app.configureMeal({ participants: ['A', 'S'], total: 100 });
      if (field.id) {
        app.input(field.id, value);
      } else {
        app.run(field.mode + '; ' + field.target + ' = ' + value);
        app.run(field.target.startsWith('meals') ? 'updateIndividualOwed()' : 'updatePaidStatus()');
      }
      await expectRejected(app, field.message);
    });
  }

  test(field.label + ' rejects the browser badInput flag even with an empty value', async (t) => {
    const app = loadApp(t);
    app.configureMeal({ participants: ['A', 'S'], total: 100 });
    if (field.id) {
      app.input(field.id, '');
      app.node(field.id).validity.badInput = true;
    } else {
      app.run(field.mode);
      app.markBadInput(field.selector);
    }
    await expectRejected(app, field.message);
  });
}

for (const sideDish of [100, 0, '']) {
  test('total 100 saves with side dish ' + (sideDish === '' ? 'blank' : sideDish), async (t) => {
    const app = loadApp(t);
    app.configureMeal({ participants: ['A', 'S'], total: 100, sideDish });
    queueSave(app);
    await app.run('saveRecord()');
    assert.equal(app.requests[0].body.total, 100);
    assert.equal(app.requests[0].body.side_dish_total, Number(sideDish));
    assert.deepEqual(app.requests[0].body.owed, { A: 50, S: 50 });
  });
}

test('decimal individual split and multiple payments including zero reach normal save', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'S'], total: 100.03, sideDish: 0.03 });
  app.run("setSplit('individual'); meals.A = 49.75; meals.S = 50.25; updateIndividualOwed()");
  app.run("setPay('multi'); paid.A = 0; paid.S = 70.01; paid.E = 30.02; updatePaidStatus()");
  queueSave(app);
  await app.run('saveRecord()');
  assert.equal(app.requests[0].body.total, 100.03);
  assert.equal(app.requests[0].body.side_dish_total, 0.03);
  assert.deepEqual(app.requests[0].body.owed, { A: 49.77, S: 50.26 });
  assert.deepEqual(app.requests[0].body.paid, { S: 70.01, E: 30.02 });
});

test('historical save resumes after synthetic login with the original amounts', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'S'], total: 100, sideDish: 20 });
  app.input('date', '2025-01-01');
  await app.run('saveRecord()');
  assert.equal(app.node('modal').classList.contains('hidden'), false);
  assert.deepEqual(app.requests, []);
  app.node('historyPassword').value = 'synthetic-password';
  app.queue({ method: 'POST', route: '/auth/v1/token?grant_type=password',
    body: { access_token: 'synthetic-session' } });
  queueSave(app);
  await app.run('doHistoryLogin()');
  assert.equal(app.requests[1].authorization, 'Bearer synthetic-session');
  assert.equal(app.requests[1].body.record_date, '2025-01-01');
  assert.equal(app.requests[1].body.total, 100);
  assert.equal(app.requests[1].body.side_dish_total, 20);
});
