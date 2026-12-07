'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp, dollarsToCents, people } = require('./helpers/load-app.cjs');
const { todayRoute, transfer, record } = require('./helpers/fixtures.cjs');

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

for (const [payer,participants,owed,expected] of [
  ['S',['A','S','E'],{A:34,S:33,E:33},[['A','S',34],['E','S',33]]],
  ['P',['S','E','J'],{A:1,S:33,E:33,J:33},[['A','P',1],['S','P',33],['E','P',33],['J','P',33]]],
  ['A',['S','E','J'],{A:1,S:33,E:33,J:33},[['S','A',33],['E','A',33],['J','A',33]]],
]) {
  test('saved single-payment average assigns the remainder to A with payer '+payer, async t=>{
    const app=loadApp(t);
    app.configureMeal({participants,total:100,sideDish:10});
    app.run('paid.__payer='+JSON.stringify(payer)+'; updateResult()');
    app.queue({method:'POST',route:'/rest/v1/dining_records',status:201},{method:'GET',route:todayRoute(app),body:[]});
    await app.run('saveRecord()');
    const payload=app.requests[0].body;
    assert.equal(payload.total,100);
    assert.equal(payload.side_dish_total,10);
    assert.deepEqual(payload.paid,{[payer]:100});
    assert.deepEqual(payload.participants,participants);
    assert.deepEqual(payload.owed,owed);
    assert.deepEqual(payload.transfers,expected.map(([from,to,amount])=>transfer({from,to,amount})));
  });
}

for(const {name,participants,paid,total,owed,transfers} of [
  {name:'A neither pays nor dines',participants:['S','E','J'],paid:{S:60,P:40},total:100,owed:{A:1,S:33,E:33,J:33},
    transfers:[['A','S',1],['E','S',26],['E','P',7],['J','P',33]]},
  {name:'A dines without paying',participants:['A','S','E'],paid:{S:60,P:40},total:100,owed:{A:34,S:33,E:33},
    transfers:[['A','S',27],['A','P',7],['E','P',33]]},
  {name:'A also advances payment',participants:['A','S','E'],paid:{A:60,P:40},total:100,owed:{A:34,S:33,E:33},
    transfers:[['S','A',26],['S','P',7],['E','P',33]]},
  {name:'the bill divides evenly',participants:['S','E','J'],paid:{S:60,P:60},total:120,owed:{S:40,E:40,J:40},
    transfers:[['E','S',20],['E','P',20],['J','P',40]]},
  {name:'A advances the exact fractional remainder from outside',participants:['S','E','J'],paid:{A:1.25,P:99},total:100.25,owed:{A:1.25,S:33,E:33,J:33},
    transfers:[['S','P',33],['E','P',33],['J','P',33]]},
]){
  test('multi-payment remainder: '+name, async t=>{
    const app=loadApp(t);
    app.configureMeal({participants,total,sideDish:10});
    app.run("setPay('multi'); Object.assign(paid,"+JSON.stringify(paid)+"); updatePaidStatus(); updateResult()");
    const preview=app.node('result').innerHTML;
    if(total!==120)assert.match(preview,/尾差：NT\$ 1(?:\.25)?，由 A 承擔/);
    else assert.doesNotMatch(preview,/尾差/);
    assert.doesNotMatch(preview,/應付金額與總餐費不同/);
    app.queue({method:'POST',route:'/rest/v1/dining_records',status:201},{method:'GET',route:todayRoute(app),body:[]});
    await app.run('saveRecord()');
    const payload=app.requests[0].body;
    assert.equal(payload.total,total);
    assert.equal(payload.side_dish_total,10);
    assert.deepEqual(payload.paid,paid);
    assert.equal(Object.values(payload.paid).reduce((sum,value)=>sum+value,0),total);
    assert.deepEqual(payload.participants,participants);
    assert.deepEqual(payload.owed,owed);
    assert.equal(Object.values(payload.owed).map(dollarsToCents).reduce((sum,value)=>sum+value,0),dollarsToCents(total));
    assert.deepEqual(payload.transfers,transfers.map(([from,to,amount])=>transfer({from,to,amount})));
  });
}

test('history keeps previously saved transfer amounts', t=>{
  const app=loadApp(t);
  const historic=record([transfer({amount:33.33})],{total:100});
  assert.match(app.run('recordText('+JSON.stringify(historic)+',true)'),/NT\$ 33\.33/);
});

const transferCases = [
  { name: 'one non-participant payer and three debtors', total: 900,
    participants: ['A', 'E', 'J'], owed: { A: 30000, E: 30000, J: 30000 }, paid: { S: 90000 }, single: true, moved: 90000 },
  { name: 'split payment includes a non-participant and a fully paid diner', total: 900,
    participants: ['A', 'E', 'J'], owed: { A: 30000, E: 30000, J: 30000 }, paid: { S: 60000, A: 30000 }, moved: 60000 },
  { name: 'multiple creditors and debtors with decimal amounts', total: 1.03,
    participants: ['A', 'S', 'E', 'J'], owed: { A: 103, S: 0, E: 0, J: 0 }, paid: { S: 35, P: 68 }, moved: 103 },
  { name: 'individual meals, side dish and split payment', total: 1,
    participants: ['A', 'E', 'J'], owed: { A: 34, E: 33, J: 33 }, paid: { S: 75, E: 25 }, sideDish: 0.01,
    meals: { A: 0.33, E: 0.33, J: 0.33 }, moved: 75 },
  { name: 'everyone already paid their own whole-dollar share', total: 300,
    participants: ['A', 'S', 'E'], owed: { A: 10000, S: 10000, E: 10000 }, paid: { A: 10000, S: 10000, E: 10000 }, moved: 0 },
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
    assert.equal(Object.values(owed).map(dollarsToCents).reduce((sum,value)=>sum+value,0),total);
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
