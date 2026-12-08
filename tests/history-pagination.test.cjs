'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadApp } = require('./helpers/load-app.cjs');
const { historyRoute, record, transfer } = require('./helpers/fixtures.cjs');

test('Taipei month changes at 16:00 UTC and uses prior December in January', t => {
  const app=loadApp(t);
  assert.deepEqual(app.read("historyMonthBounds(new Date('2025-12-31T15:59:00Z'))"),{current:'2025-12',previous:'2025-11'});
  assert.deepEqual(app.read("historyMonthBounds(new Date('2025-12-31T16:00:00Z'))"),{current:'2026-01',previous:'2025-12'});
});

test('empty and small history render safely; over ten old complete rows expand in five stable steps', async t=>{
  const app=loadApp(t,{authenticated:true});
  app.queue({method:'GET',route:historyRoute,body:[]});
  await app.run('loadHistory()');
  assert.match(app.node('historyRecords').innerHTML,/目前沒有紀錄/);
  assert.doesNotMatch(app.node('historyRecords').innerHTML,/往前查詢/);
  const batch=Array.from({length:12},(_,i)=>record([],{
    id:200-i,restaurant:'Old item '+(200-i),record_date:'2025-10-01',meal_time:'12:00',
  }));
  const overdue=record([transfer()],{id:100,restaurant:'Open bill',record_date:'2025-07-01'});
  app.queue(
    {method:'GET',route:historyRoute,body:batch.slice(0,6)},
    {method:'GET',route:historyRoute+'&id=lt.195',body:batch.slice(6)},
    {method:'GET',route:historyRoute+'&id=lt.189',body:[overdue]},
    {method:'GET',route:historyRoute+'&id=lt.100',body:[]},
  );
  await app.run('loadHistory()');
  const html=()=>app.node('historyRecords').innerHTML;
  assert.match(html(),/Open bill/);
  assert.doesNotMatch(html(),/Old item/);
  for(const count of [5,10,12]){
    app.run('renderHistory(true)');
    assert.equal([...html().matchAll(/Old item/g)].length,count);
    assert.match(html(),/Open bill/);
  }
  assert.doesNotMatch(html(),/往前查詢/);
  assert.ok(html().indexOf('Old item 200')<html().indexOf('Old item 199'));
});

test('open previous month retains the entire previous month and older unknown and partial records',t=>{
  const app=loadApp(t);
  const rows=[
    record([],{id:1,record_date:'2025-12-01'}),
    record([transfer()],{id:2,record_date:'2025-12-12'}),
    record([{from:'A'}],{id:3,record_date:'2025-11-10'}),
    record([transfer(),transfer({settled:true})],{id:4,record_date:'2025-11-10'}),
    record([],{id:5,record_date:'2025-11-10'}),
  ];
  const view=app.read('historyDisplay('+JSON.stringify(rows)+", '', 'all', new Set(), new Date('2026-01-02'))");
  assert.deepEqual(view.visible.map(row=>row.id),[2,1,4,3]);
  assert.deepEqual(view.folded.map(row=>row.id),[5]);
});
