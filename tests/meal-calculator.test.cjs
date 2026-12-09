'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');

test('meal calculator chains exact cent arithmetic and formats the draft result', t => {
  const { read } = loadApp(t);
  for (const [expression, text] of [
    ['580 − 460', '120'],
    ['100+30.25-5.5+2', '126.75'],
    ['0.1 + .2 - 0.30', '0'],
    ['-5 + 15', '10'],
    ['999999999999.98 + 0.01', '999999999999.99'],
  ]) {
    assert.deepEqual(read('calculateMealExpression(' + JSON.stringify(expression) + ')'), { text, canApply: true });
  }
});

test('meal calculator rejects unfinished and malformed expressions without rounding', t => {
  const { read } = loadApp(t);
  for (const expression of ['', '10+', '-', '1++2', '1.005+1', '2*3', '1e2', 'Infinity', 'NaN', '9'.repeat(121)]) {
    assert.equal(read('calculateMealExpression(' + JSON.stringify(expression) + ')'), null, expression);
  }
});

test('meal calculator displays negative and unsafe results without allowing transfer', t => {
  const { read } = loadApp(t);
  for (const [expression, text] of [
    ['1-2.05', '-1.05'],
    ['90071992547409.91', '90071992547409.91'],
    ['90071992547409.92', '90071992547409.92'],
  ]) {
    assert.deepEqual(read('calculateMealExpression(' + JSON.stringify(expression) + ')'), { text, canApply: false });
  }
});
