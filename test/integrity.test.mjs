import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulateDca} from '../src/dca.mjs';
import {volatilityFromSeries} from '../src/risk.mjs';
import {WatchStore} from '../src/watch.mjs';
const day=86400000;
test('large contributions do not hide drawdown',()=>{
  const r=simulateDca([10,1].map((price,i)=>({price,t:i*day})),{amountPerBuy:100,intervalDays:1});
  assert.equal(r.finalValue,110);
  assert.equal(r.minimumValue,100);
  assert.equal(r.worst.pnl,-90);
  assert.equal(r.maxDrawdownPct,90);
});
test('gaps are disclosed instead of filled',()=>{
  const series=[{price:10,t:0},{price:5,t:2*day}];
  assert.throws(()=>simulateDca(series),/gaps/);
  assert.equal(volatilityFromSeries(series),null);
});
test('watch separates demo and live tokens sharing a key',()=>{
  const w=new WatchStore();
  const live={source:'coingecko',t:1,liquidityUsd:100};
  w.add('same','Live',live);w.add('same','Demo',{...live,source:'demo'});
  assert.equal(w.list().length,2);
  w.check('same',{...live,t:2,liquidityUsd:20});
  assert.equal(w.list().find(i=>i.label==='Live').alerts[0].severity,'critical');
  assert.equal(w.list().find(i=>i.label==='Demo').alerts.length,0);
});
