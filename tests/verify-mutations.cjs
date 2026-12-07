'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const probes = [
  {
    name: 'discard individual side-dish remainder cents',
    file: 'split.test.cjs',
    test: '^individual meals add side-dish cents',
    original: 'base+(i<rem?1:0)',
    replacement: 'base',
  },
  {
    name: 'classify a legacy transfer as unpaid',
    file: 'settlement.test.cjs',
    test: '^settlement status: unknown$',
    original: "typeof t?.settled!=='boolean'))return'unknown'",
    replacement: "typeof t?.settled!=='boolean'))return'unsettled'",
  },
  {
    name: 'reject wallet settlement with a negative resulting balance',
    file: 'wallet.test.cjs',
    test: '^150 - 200 previews',
    original: "after=(cents(balance)-cents(t.amount))/100;if(!confirm(",
    replacement: "after=(cents(balance)-cents(t.amount))/100;if(after<0)return;if(!confirm(",
  },
  {
    name: 'send a wallet request to an unexpected external origin',
    file: 'wallet.test.cjs',
    test: '^wallet bootstrap consumes',
    original: 'fetch(SUPABASE_URL+path',
    replacement: "fetch('https://blocked.test.invalid'+path",
    output: /External fetch blocked/,
  },
  {
    name: 'remove the side-dish upper bound before save',
    file: 'amount-validation.test.cjs',
    test: '^a side-dish subtotal cannot exceed',
    original: "if(sideDishTotal>total)return alert('小菜金額不可大於總餐費。');",
    replacement: '',
    output: /Invalid dining amounts must be rejected before POST/,
  },
  {
    name: 'remove the individual payer amount check before save',
    file: 'amount-validation.test.cjs',
    test: '^a negative payer amount cannot offset',
    original: "if(payMode==='multi'&&PEOPLE.some(p=>invalidAmount",
    replacement: "if(false&&payMode==='multi'&&PEOPLE.some(p=>invalidAmount",
    output: /Invalid dining amounts must be rejected before POST/,
  },
  {
    name: 'discard pending wallet operation after a lost response',
    file: 'wallet.test.cjs',
    test: '^ambiguous topup keeps',
    original: 'if(e.status>=400&&e.status<500&&e.status!==408)sessionStorage.removeItem(storageKey);',
    replacement: 'sessionStorage.removeItem(storageKey);',
  },
  {
    name: 'allow a wallet-settled record to enter the delete flow',
    file: 'wallet.test.cjs',
    test: '^wallet deletion guard blocks',
    original: 'if(record?.transfers?.some(t=>t?.settlement_method',
    replacement: 'if(false&&record?.transfers?.some(t=>t?.settlement_method',
    output: /Active wallet settlement must stop deletion/,
  },
];

function runProbe(probe, mutate) {
  const options = [];
  if (mutate) {
    // Only the child process sees this preload. Its VM compiles a changed
    // source string held in memory, and index.html remains untouched.
    const preload = `
      import { createRequire } from 'node:module';
      import assert from 'node:assert/strict';
      const require = createRequire(${JSON.stringify(__filename)});
      const helper = require('./helpers/load-app.cjs');
      const loadApp = helper.loadApp;
      helper.loadApp = (t, options = {}) => loadApp(t, {
        ...options,
        mutate(source) {
          const original = ${JSON.stringify(probe.original)};
          const position = source.indexOf(original);
          assert.ok(position >= 0, 'Mutation anchor missing');
          return source.slice(0, position) + ${JSON.stringify(probe.replacement)} +
            source.slice(position + original.length);
        },
      });
    `;
    options.push('--import', 'data:text/javascript,' + encodeURIComponent(preload));
  }
  return spawnSync(process.execPath, [
    ...options, '--test', '--test-reporter=tap', '--test-name-pattern', probe.test,
    path.join(__dirname, probe.file),
  ], { encoding: 'utf8' });
}

for (const probe of probes) {
  const baseline = runProbe(probe, false);
  const baselineOutput = baseline.stdout + baseline.stderr;
  assert.equal(baseline.status, 0, baselineOutput);
  assert.match(baselineOutput, /^# pass 1$/m);
  const mutant = runProbe(probe, true);
  const output = mutant.stdout + mutant.stderr;
  assert.equal(mutant.status, 1, output);
  assert.match(output, /^# fail 1$/m);
  assert.doesNotMatch(output, /Mutation anchor missing/);
  assert.match(output, probe.output ?? /ERR_ASSERTION/);
  console.log('PASS: detected ' + probe.name);
}
