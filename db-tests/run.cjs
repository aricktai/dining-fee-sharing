'use strict';

const assert = require('node:assert/strict');
const { appendFileSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { connect } = require('./helpers/container.cjs');
const { cases, quote, auth, memberSubject } = require('./cases/wallet.cjs');
require('./cases/integrity.cjs');
require('./cases/hardening.cjs');
require('./cases/compensation.cjs');
require('./cases/shared-login.cjs');
require('./cases/shared-favorites.cjs');
require('./cases/history-edit.cjs');
const { scenarios, resetFixtures } = require('./cases/concurrency.cjs');

const root = path.resolve(__dirname, '..');
const load = filename => readFileSync(path.join(root, filename), 'utf8');
const migrations = [
  'supabase/migrations/20260920_add_side_dish_total.sql',
  'supabase/migrations/20260920_add_settlement_status.sql',
  'supabase/migrations/20260922000000_v4_wallets.sql',
];
const results = [];
const candidate = 'supabase/migrations/20261206000000_v404_wallet_integrity_hardening.sql';
const favoritesMigration = 'supabase/migrations/20261208000000_v42_shared_favorites.sql';
const historyMigration = 'supabase/migrations/20261209000000_v43_history_edit.sql';
const favoriteOrderMigration = 'supabase/migrations/20261210000000_v46_favorite_order.sql';
const summaryFile = process.env.GITHUB_STEP_SUMMARY;
const bindSyntheticMember = 'INSERT INTO public.dining_shared_login(subject) VALUES ('+quote(memberSubject)+');';

function report(group, name, status, detail = '', characterization = false) {
  results.push({ group, name, status, characterization });
  console.log(status + ' [' + group + '] ' + name + (characterization ? ' (characterization)' : '') +
    (detail ? ' — ' + detail.replace(/\s*\r?\n\s*/g,' ') : ''));
}

async function run() {
  let instance;
  try {
    instance = await connect();
    console.log('Verified isolated PostgreSQL 17.11, dedicated database and per-run marker; no published ports.');
    for (const filename of ['db-tests/bootstrap/auth-shim.sql', 'db-tests/bootstrap/baseline.sql',
      ...migrations]) {
      console.log('Apply base: '+filename);
      await instance.run('BEGIN;\n' + load(filename) + '\nCOMMIT;');
    }
    const database = await instance.createFreshCandidateDatabase();
    console.log('Apply fresh: '+candidate);
    await database.run(load(candidate));
    await database.run(load('db-tests/fixtures/assertions.sql'));
    assert.equal(await database.run('SELECT count(*) FROM public.dining_shared_login;'),'0');
    await database.run(bindSyntheticMember);
    report('Migration / Schema','fresh V4.0.4 installs all four original-source migrations','PASS');
    console.log('Apply fresh: '+favoritesMigration);
    await database.run(load(favoritesMigration));
    await database.run(load(historyMigration));
    await database.run(load(favoriteOrderMigration));

    try {
      const oldData = `SELECT jsonb_build_object(
        'wallets',(SELECT jsonb_agg(to_jsonb(w) ORDER BY person) FROM public.wallets w),
        'ledger',(SELECT jsonb_agg(to_jsonb(t)-'operation_record_id'-'wallet_generation' ORDER BY id) FROM public.wallet_transactions t),
        'meals',(SELECT jsonb_agg(to_jsonb(r)-'history_revision'-'settlement_revision'-'history_finance_open' ORDER BY id)
                 FROM public.dining_records r))::text;`;
      await instance.run(load('db-tests/fixtures/v403-upgrade.sql'));
      const before = await instance.run(oldData);
      await instance.run('BEGIN;\n' + load(migrations[2]) + '\nCOMMIT;');
      assert.equal(await instance.run(oldData),before);
      report('Migration / Schema','historical wallet migration rerun preserves V4.0.3 wallet balance, ledger and dining rows','PASS');
      console.log('Apply V4.0.3 upgrade: '+candidate);
      await instance.run(load(candidate));
      assert.equal(await instance.run(oldData),before);
      await instance.run(load(candidate));
      assert.equal(await instance.run(oldData),before);
      report('Migration / Schema','V4.0.3 upgrade and V4.0.4 rerun preserve every old wallet, ledger and dining field','PASS');
      await instance.run(load(favoritesMigration));
      assert.equal(await instance.run(oldData),before);
      report('Shared favorites','V4.2 upgrade preserves every dining, wallet and ledger field','PASS');
      await instance.run(load('db-tests/fixtures/assertions.sql'));
      assert.equal(await instance.run('SELECT count(*) FROM public.dining_shared_login;'),'0');
      await instance.run(bindSyntheticMember);
      await instance.run("SET ROLE anon; SELECT public.dining_add_favorite('V4.2 synthetic favorite');");
      await instance.run(load(historyMigration));
      assert.equal(await instance.run(oldData),before);
      assert.equal(await instance.run('SELECT count(*) FROM public.dining_records WHERE history_finance_open;'),'0');
      report('History edit','pre-V4.3 dining and wallet data remains unchanged and finance begins closed','PASS');
      assert.equal(await instance.run('SET ROLE anon; SELECT name FROM public.dining_shared_favorites;'), 'V4.2 synthetic favorite');
      report('Shared favorites','V4.3 upgrade preserves the V4.2 favorite and its anonymous read','PASS');
      await instance.run("SET ROLE anon; SELECT public.dining_add_favorite('Alpha synthetic favorite');");
      await instance.run(load(favoriteOrderMigration));
      assert.equal(await instance.run(oldData),before);
      assert.deepEqual(JSON.parse(await instance.run('SET ROLE anon; SELECT public.dining_list_favorites();')),
        { names: ['Alpha synthetic favorite','V4.2 synthetic favorite'], revision: '0' });
      report('Shared favorites','V4.6 upgrade preserves Dining data and defaults to the legacy name order','PASS');
      await instance.run(`BEGIN; ${auth}
        SELECT dining_test.ok((SELECT COUNT(*) FROM public.dining_records)=6,'history, including unknown data, readable');
        SELECT dining_test.reject('DELETE FROM public.dining_records WHERE id=21','P0001','dining_wallet_delete_blocked');
        SELECT dining_test.reject('SELECT public.reverse_wallet_settlement(24,0,''missing'')','P0001','transaction not found');
        SELECT dining_test.reject('SELECT public.wallet_apply_change(''P'',''topup'',1,NULL,''poison'')','P0001','invalid stored wallet balance');
        SELECT dining_test.ok(EXISTS(SELECT FROM public.wallet_transactions WHERE reference_key='upgrade-orphan' AND dining_record_id IS NULL),'orphan retained');
        SELECT public.set_transfer_cash(22,0,false,'2026-01-02T00:00:00Z');
        SELECT public.settle_transfer_with_wallet(25,0,'wallet-settlement:25:0:S:A:1200:0');
        SELECT public.reverse_wallet_settlement(21,0,'wallet-reversal:'||
          (SELECT id FROM public.wallet_transactions WHERE reference_key='wallet-settlement:21:0:A:S:20000:1'));
        SELECT dining_test.ok(dining_test.balance('A')=150 AND dining_test.balance('S')=38,'valid legacy operations continue');
        DELETE FROM public.dining_records WHERE id=21;
        SELECT dining_test.ok((SELECT COUNT(*) FROM public.wallet_transactions WHERE transfer_from='A')=4,'audit ledger retained after legacy delete');
        ROLLBACK;`);
      assert.equal(await instance.run(oldData),before);
      report('Migration / Schema','legacy valid operations continue and anomalies fail closed without rewriting data','PASS');
    } catch (error) {
      report('Migration / Schema','V4.0.3 upgrade or legacy compatibility','FAIL',error.message);
    }
    // Keep the first NULL-claim case in a fresh session. The real PG custom
    // setting can become an empty string after another case has set it.
    for (const { group, name, body, characterization } of cases) {
      const sql = `SELECT dining_test.run_case(${quote(name)},${quote(body)},${characterization});`;
      const result = JSON.parse(await database.run(sql));
      report(group, name, result.status, result.detail, characterization);
    }

    for (const scenario of scenarios) {
      try {
        report(scenario.group,scenario.name,'PASS',await scenario.execute(database));
      } catch (error) {
        report(scenario.group,scenario.name,'FAIL',error.message);
      }
    }

    await resetFixtures(database);
    for (const [name, test, anchor, replacement] of [
      ['reference scope guard','a reversed transaction reference belongs only to its original meal',
        'OR coalesce(v_tx.operation_record_id,v_tx.dining_record_id) IS DISTINCT FROM p_id','OR false'],
      ['delete guard reads outstanding ledger','single active debit blocks legacy or direct DELETE and never auto-refunds',
        'IF public.dining_outstanding_wallet(OLD.id,NULL) OR EXISTS','IF false OR EXISTS'],
      ['cash operation protects active ledger','untracked legacy cash cancellation needs a ledger-free transfer',
        'OR public.dining_outstanding_wallet(p_dining_record_id,p_transfer_index) THEN','THEN'],
      ['reversal source scope guard','reject a ledger source belonging to a different transfer or record',
        'IF v_source.person IS DISTINCT FROM v_person','IF false AND (v_source.person IS DISTINCT FROM v_person',
        ],
    ]) {
      try {
        const body = cases.find(item=>item.name===test).body;
        const sql = load(candidate);
        assert.equal(sql.split(anchor).length,2,'expected one SQL mutation anchor');
        let mutant = sql.replace(anchor,replacement).replace(/COMMIT;\s*$/,'');
        if (name==='reversal source scope guard') {
          mutant = mutant.replace('WHERE reverses_transaction_id=v_source.id) THEN',
            'WHERE reverses_transaction_id=v_source.id)) THEN');
        }
        const result = JSON.parse(await database.run(mutant+
          `\nSELECT dining_test.run_case(${quote(test)},${quote(body)},false);\nROLLBACK;`));
        assert.equal(result.status,'FAIL','regression did not detect mutant');
        assert.match(result.detail,/Unexpected success/);
        report('DB Mutation',name,'PASS');
      } catch (error) {
        report('DB Mutation',name,'FAIL',error.message);
      }
    }
  } catch (error) {
    report('Environment','isolated database setup or test execution','BLOCKED',error.message);
  } finally {
    try {
      instance?.cleanup();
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
