import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WatchStore } from '../src/watch.mjs';

test('watchlist persists to disk and reloads', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'ltg-')), 'watchlist.json');
  const snap = { t: 1, priceUsd: 1, liquidityUsd: 100_000, volume24hUsd: 5_000 };
  const store = new WatchStore(file);
  store.add('addr1', 'Token One (ONE)', snap);
  store.check('addr1', { ...snap, t: 2, liquidityUsd: 40_000 });

  const reloaded = new WatchStore(file);
  const items = reloaded.list();
  assert.equal(items.length, 1);
  assert.equal(items[0].label, 'Token One (ONE)');
  assert.equal(items[0].lastSnapshot.liquidityUsd, 40_000);

  assert.equal(reloaded.remove('addr1'), true);
  assert.equal(new WatchStore(file).list().length, 0);
});
