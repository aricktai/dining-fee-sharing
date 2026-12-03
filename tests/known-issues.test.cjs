'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');
const { todayRoute } = require('./helpers/fixtures.cjs');

function captureUnexpectedSave(app) {
  // Either the app rejects the form, or the mock captures exactly what it
  // would have sent before it reloads today's records.
  app.queue(
    { method: 'POST', route: '/rest/v1/dining_records', status: 201, optional: true },
    { method: 'GET', route: todayRoute(app), body: [], optional: true },
  );
}

test('known V4.0.1 defect: a side-dish subtotal cannot exceed the meal total', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'S'], total: 100, sideDish: 110 });
  captureUnexpectedSave(app);
  await app.run('saveRecord()');
  assert.deepEqual(app.requests.filter(({ method }) => method === 'POST')
    .map(({ body }) => ({ total: body.total, side_dish_total: body.side_dish_total })), [],
  'An included subtotal above the total must be rejected before POST');
});

test('known V4.0.1 defect: a negative payer amount cannot offset another payer at save', async (t) => {
  const app = loadApp(t);
  app.configureMeal({ participants: ['A', 'S'], total: 100 });
  app.run("setPay('multi'); paid.A = -10; paid.S = 110; updatePaidStatus(); updateResult()");
  captureUnexpectedSave(app);
  await app.run('saveRecord()');
  assert.deepEqual(app.requests.filter(({ method }) => method === 'POST')
    .map(({ body }) => ({ paid: body.paid, transfers: body.transfers.map(({ from, to, amount }) => ({ from, to, amount })) })), [],
  'A negative payment violates the payment input min=0 and must be rejected before POST');
});
