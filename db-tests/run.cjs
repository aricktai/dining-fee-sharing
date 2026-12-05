'use strict';

const assert = require('node:assert/strict');
const { appendFileSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { connect } = require('./helpers/container.cjs');
const { cases, quote, auth, apply, select } = require('./cases/wallet.cjs');
require('./cases/integrity.cjs');
const { scenarios } = require('./cases/concurrency.cjs');

const root = path.resolve(__dirname, '..');
const load = filename => readFileSync(path.join(root, filename), 'utf8');
const migrations = [
  'supabase/migrations/20260920_add_side_dish_total.sql',
  'supabase/migrations/20260920_add_settlement_status.sql',
  'supabase/migrations/20260922000000_v4_wallets.sql',
];
const results = [];
const summaryFile = process.env.GITHUB_STEP_SUMMARY;

function report(group, name, status, detail = '', characterization = false) {
  results.push({ group, name, status, characterization });
  console.log(status + ' [' + group + '] ' + name + (characterization ? ' (characterization)' : '') +
    (detail ? ' — ' + detail.replace(/\s*\r?\n\s*/g,' ') : ''));
}

async function run() {
  let database;
  try {
    database = await connect();
    console.log('Verified isolated PostgreSQL 17.11, dedicated database and per-run marker; no published ports.');
    for (const filename of ['db-tests/bootstrap/auth-shim.sql', 'db-tests/bootstrap/baseline.sql',
      ...migrations, 'db-tests/fixtures/assertions.sql']) {
      await database.run('BEGIN;\n' + load(filename) + '\nCOMMIT;');
    }
    // Keep the first NULL-claim case in a fresh session. The real PG custom
    // setting can become an empty string after another case has set it.
    for (const { group, name, body, characterization } of cases) {
      const sql = `SELECT dining_test.run_case(${quote(name)},${quote(body)},${characterization});`;
      const result = JSON.parse(await database.run(sql));
      report(group, name, result.status, result.detail, characterization);
    }

    try {
      await database.run('BEGIN;'+auth+select(apply('A','topup','13.25',null,'repeat-migration'))+'COMMIT;');
      const before = await database.run('SELECT dining_test.snapshot(1)::text;');
      await database.run('BEGIN;\n' + load(migrations[2]) + '\nCOMMIT;');
      assert.equal(await database.run('SELECT dining_test.snapshot(1)::text;'),before);
      report('Migration / Schema','rerun preserves wallet balance, ledger and legacy dining row','PASS');
    } catch (error) {
      report('Migration / Schema','rerun preserves wallet balance, ledger and legacy dining row','FAIL',error.message);
    }

    for (const scenario of scenarios) {
      try {
        report(scenario.group,scenario.name,'PASS',await scenario.execute(database));
      } catch (error) {
        report(scenario.group,scenario.name,'FAIL',error.message);
      }
    }
  } catch (error) {
    report('Environment','isolated database setup or test execution','BLOCKED',error.message);
  } finally {
    try {
      database?.cleanup();
    } catch (error) {
      report('Environment','remove runner-owned local container','BLOCKED',error.message);
    }
  }

  const counts = { PASS:0, FAIL:0, SKIP:0, BLOCKED:0 };
  for (const result of results) counts[result.status]++;
  const text = 'Total ' + results.length + ' | ' + Object.entries(counts).map(([key, value])=>key+' '+value).join(' | ') +
    ' | Characterization ' + results.filter(result=>result.characterization).length;
  console.log(text);
  if (summaryFile) appendFileSync(summaryFile, '### PostgreSQL integration\n\n' + text + '\n\n');
  process.exitCode = counts.FAIL || counts.BLOCKED || counts.SKIP ? 1 : 0;
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
