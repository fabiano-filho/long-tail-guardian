import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

// Watch agent: keep a list of tokens and flag anomalies between snapshots.
//
// A snapshot is { t, priceUsd, liquidityUsd, volume24hUsd }.
// detectAnomalies(prev, next) is pure and unit-tested; the store persists
// to a JSON file when given a path (data/watchlist.json by default in the
// server), so the watch list survives restarts.

export function detectAnomalies(prev, next) {
  const alerts = [];
  if (!prev || !next || prev.source !== next.source) return alerts;

  if (prev.liquidityUsd > 0 && next.liquidityUsd != null) {
    const dropPct = ((prev.liquidityUsd - next.liquidityUsd) / prev.liquidityUsd) * 100;
    if (dropPct >= 30) {
      alerts.push({
        type: 'liquidity-drop',
        severity: dropPct >= 60 ? 'critical' : 'warning',
        message: `Liquidity fell ${dropPct.toFixed(0)}% since the last check. This can reduce the amount you can sell at the quoted price.`,
      });
    }
  }

  if (prev.volume24hUsd > 0 && next.volume24hUsd != null) {
    const multiple = next.volume24hUsd / prev.volume24hUsd;
    if (multiple >= 3) {
      alerts.push({
        type: 'volume-spike',
        severity: 'info',
        message: `Trading volume is ${multiple.toFixed(1)}x the previous check. Something is happening with this token.`,
      });
    } else if (multiple <= 0.2) {
      alerts.push({
        type: 'volume-collapse',
        severity: 'warning',
        message: 'Trading volume collapsed to under 20% of the previous check. Interest may be gone.',
      });
    }
  }

  if (prev.priceUsd > 0 && next.priceUsd != null) {
    const changePct = ((next.priceUsd - prev.priceUsd) / prev.priceUsd) * 100;
    if (Math.abs(changePct) >= 25) {
      alerts.push({
        type: 'price-move',
        severity: changePct < 0 ? 'warning' : 'info',
        message: `Price moved ${changePct >= 0 ? '+' : ''}${changePct.toFixed(0)}% since the last check.`,
      });
    }
  }

  return alerts;
}

export class WatchStore {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.items = new Map(); // key -> { key, label, addedAt, lastSnapshot, history: [] }
    if (filePath && existsSync(filePath)) {
      try {
        for (const item of JSON.parse(readFileSync(filePath, 'utf8'))) {
          this.items.set((item.lastSnapshot?.source??'legacy')+':'+item.key, item);
        }
      } catch (err) {
        console.error('Could not load watchlist, starting empty:', err.message);
      }
    }
  }

  save() {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath+'.tmp', JSON.stringify([...this.items.values()], null, 2));
    renameSync(this.filePath+'.tmp',this.filePath);
  }

  add(key, label, snapshot) {
    const storageKey=(snapshot?.source??'legacy')+':'+key;
    const existing = this.items.get(storageKey);
    if (existing) return existing;
    const item = { key, label: label || key, addedAt: Date.now(), lastSnapshot: snapshot || null, history: snapshot ? [snapshot] : [] };
    this.items.set(storageKey, item);
    this.save();
    return item;
  }

  remove(key,source='legacy') {
    const removed = this.items.delete(source+':'+key);
    if (removed) this.save();
    return removed;
  }

  list() {
    return [...this.items.values()].map(({ key, label, addedAt, lastSnapshot, alerts }) => ({ key, label, addedAt, lastSnapshot, alerts:alerts??[] }));
  }

  // Record a fresh snapshot for a watched token and return any anomalies.
  check(key, snapshot) {
    const item = this.items.get((snapshot?.source??'legacy')+':'+key);
    if (!item) throw new Error(`not watching: ${key}`);
    const alerts = detectAnomalies(item.lastSnapshot, snapshot);
    item.alerts = [...alerts.map(a=>({...a,t:snapshot.t})),...(item.alerts??[])].slice(0,12);
    item.lastSnapshot = snapshot;
    item.history.push(snapshot);
    if (item.history.length > 100) item.history.shift();
    this.save();
    return alerts;
  }
}
