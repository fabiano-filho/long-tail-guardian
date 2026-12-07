// Deterministic demo data, used only when no COINGECKO_API_KEY is configured
// (or when the live API call fails). The UI always labels this as DEMO so
// nobody mistakes it for real market data.

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

// A young, thin, volatile long-tail token: exactly the kind the semaphore
// should flag yellow/red. Price history includes a pump and a deep drawdown
// so the honest DCA simulator has a bad moment to show.
export function demoToken(query = '') {
  const rand = seededRandom(42);
  const days = 180;
  const now = Date.now();
  const series = [];
  let price = 0.012;
  for (let d = days; d >= 0; d--) {
    const t = now - d * 24 * 60 * 60 * 1000;
    const age = days - d;
    let drift = 0.002;
    if (age > 60 && age <= 75) drift = 0.09; // pump
    if (age > 75 && age <= 95) drift = -0.07; // crash
    price = Math.max(0.0004, price * (1 + drift + (rand() - 0.5) * 0.14));
    series.push({ t, price });
  }
  const last = series[series.length - 1].price;
  const prev = series[series.length - 2].price;
  return {
    source: 'demo',
    id: 'demo-longtail',
    name: 'Demo LongTail Token',
    symbol: 'DLT',
    address: query || 'Demo1111111111111111111111111111111111111',
    priceUsd: last,
    marketCapUsd: 420_000,
    volume24hUsd: 18_500,
    liquidityUsd: 64_000,
    ageDays: 23,
    topHolderPct: 31,
    priceChange24hPct: ((last - prev) / prev) * 100,
    series,
  };
}
