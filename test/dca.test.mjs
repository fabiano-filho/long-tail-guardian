import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateDca } from '../src/dca.mjs';

const day = 86_400_000;
const series = (prices) => prices.map((price, i) => ({ t: i * day, price }));

test('flat price: no profit, no loss', () => {
  const r = simulateDca(series([10, 10, 10, 10]), { amountPerBuy: 100, intervalDays: 1 });
  assert.equal(r.buyCount, 4);
  assert.equal(r.totalInvested, 400);
  assert.equal(r.finalValue, 400);
  assert.equal(r.pnl, 0);
  assert.equal(r.maxDrawdownPct, 0);
});

test('rising price: DCA profits but less than lump sum', () => {
  const r = simulateDca(series([10, 20, 40]), { amountPerBuy: 100, intervalDays: 1 });
  // buys: 10 + 5 + 2.5 = 17.5 units; final value 17.5 * 40 = 700
  assert.equal(r.finalValue, 700);
  assert.equal(r.pnl, 400);
  assert.equal(r.lumpSum.finalValue, 1200);
});

test('crash after pump: worst moment and drawdown are reported', () => {
  const r = simulateDca(series([10, 100, 5, 5]), { amountPerBuy: 100, intervalDays: 1 });
  assert.ok(r.worst.pnl < 0, 'worst moment should show a loss');
  assert.ok(r.maxDrawdownPct > 50, `drawdown should be deep, got ${r.maxDrawdownPct}`);
  assert.ok(r.finalValue < r.totalInvested);
});

test('weekly interval buys roughly once a week', () => {
  const prices = Array.from({ length: 29 }, () => 10);
  const r = simulateDca(series(prices), { amountPerBuy: 50, intervalDays: 7 });
  assert.equal(r.buyCount, 5); // days 0, 7, 14, 21, 28
  assert.equal(r.totalInvested, 250);
});

test('rejects invalid input', () => {
  assert.throws(() => simulateDca(series([10]), {}));
  assert.throws(() => simulateDca(series([10, 10]), { amountPerBuy: 0 }));
});

test('monthly buys clamp February and return to the original day in March',()=>{
  const points=Array.from({length:65},(_,i)=>({t:Date.UTC(2024,0,31)+i*day,price:2}));
  const r=simulateDca(points,{monthly:true,amountPerBuy:12.34});
  assert.deepEqual(r.buys.map(b=>new Date(b.t).toISOString().slice(0,10)),['2024-01-31','2024-02-29','2024-03-31']);
  assert.equal(r.totalInvested,37.02);
});
