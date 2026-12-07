import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreRisk, volatilityFromSeries } from '../src/risk.mjs';
import { detectAnomalies } from '../src/watch.mjs';

test('established liquid token scores green', () => {
  const r = scoreRisk({
    liquidityUsd: 5_000_000, ageDays: 900, topHolderPct: 4,
    volatility30dPct: 2.5, marketCapUsd: 50_000_000, volume24hUsd: 2_000_000,
    priceChange24hPct: 3,
  });
  assert.equal(r.level, 'green');
  assert.ok(r.score < 28);
});

test('new illiquid concentrated token scores red', () => {
  const r = scoreRisk({
    liquidityUsd: 4_000, ageDays: 2, topHolderPct: 65,
    volatility30dPct: 22, marketCapUsd: 300_000, volume24hUsd: 500,
    priceChange24hPct: 240,
  });
  assert.equal(r.level, 'red');
  assert.ok(r.score >= 55);
  assert.ok(r.reasons.length >= 4);
  assert.ok(r.reasons.every((x) => x.message.length > 10));
});

test('missing data is penalised, not ignored', () => {
  const r = scoreRisk({
    liquidityUsd: null, ageDays: null, topHolderPct: null,
    volatility30dPct: null, marketCapUsd: null, volume24hUsd: null,
    priceChange24hPct: null,
  });
  assert.ok(r.score >= 20);
  assert.notEqual(r.level, 'green');
});

test('volatility from a flat series is zero', () => {
  const s = Array.from({ length: 31 }, (_, i) => ({ t: i * 86400000, price: 10 }));
  assert.equal(volatilityFromSeries(s), 0);
});

test('watch agent flags a liquidity rug', () => {
  const alerts = detectAnomalies(
    { priceUsd: 1, liquidityUsd: 100_000, volume24hUsd: 10_000 },
    { priceUsd: 0.4, liquidityUsd: 20_000, volume24hUsd: 50_000 },
  );
  assert.ok(alerts.some((a) => a.type === 'liquidity-drop' && a.severity === 'critical'));
  assert.ok(alerts.some((a) => a.type === 'volume-spike'));
  assert.ok(alerts.some((a) => a.type === 'price-move'));
});

test('watch agent stays quiet when nothing changed', () => {
  const snap = { priceUsd: 1, liquidityUsd: 100_000, volume24hUsd: 10_000 };
  assert.deepEqual(detectAnomalies(snap, { ...snap }), []);
});
