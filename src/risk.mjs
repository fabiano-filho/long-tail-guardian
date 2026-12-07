// Pure risk scoring for the "Is this a scam?" semaphore.
//
// Input metrics (any may be null when the API does not provide them):
//   liquidityUsd            total DEX liquidity in USD
//   ageDays                 days since the token first traded
//   topHolderPct            % of supply in the largest token account (0-100;
//                           may be a pool/exchange account)
//   volatility30dPct        stdev of daily returns over 30d, in %
//   marketCapUsd            market cap in USD
//   volume24hUsd            24h trading volume in USD
//   priceChange24hPct       24h price change in %
//
// Output: { score (0 = safest, 100 = riskiest), level: 'green'|'yellow'|'red',
//           reasons: [{ factor, points, message }] } with plain-language messages.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function scoreRisk(m) {
  const reasons = [];
  let score = 0;
  const add = (factor, points, message) => {
    const p = Math.round(clamp(points, 0, 40));
    if (p > 0) reasons.push({ factor, points: p, message });
    score += p;
  };

  // Liquidity: can you actually sell without crashing the price?
  if (m.liquidityUsd == null) {
    add('liquidity', 18, 'We could not find liquidity data for this token, which is itself a warning sign.');
  } else if (m.liquidityUsd < 10_000) {
    add('liquidity', 35, `Liquidity is only about $${fmt(m.liquidityUsd)}. Selling even a small amount could crash the price.`);
  } else if (m.liquidityUsd < 100_000) {
    add('liquidity', 22, `Liquidity is low (about $${fmt(m.liquidityUsd)}). Exiting a position may be hard.`);
  } else if (m.liquidityUsd < 1_000_000) {
    add('liquidity', 10, `Liquidity is modest (about $${fmt(m.liquidityUsd)}).`);
  } else {
    reasons.push({ factor: 'liquidity', points: 0, message: `Liquidity looks healthy (about $${fmt(m.liquidityUsd)}).` });
  }

  // Age: brand-new tokens are where most rugs happen.
  if (m.ageDays == null) {
    add('age', 12, 'We could not tell how old this token is.');
  } else if (m.ageDays < 7) {
    add('age', 25, `This token is only ${Math.max(0, Math.floor(m.ageDays))} day(s) old. A short track record makes the reported risk less certain.`);
  } else if (m.ageDays < 30) {
    add('age', 15, `This token is less than a month old (${Math.floor(m.ageDays)} days). It has not survived a real test yet.`);
  } else if (m.ageDays < 180) {
    add('age', 6, `This token is ${Math.floor(m.ageDays)} days old — still young.`);
  } else {
    reasons.push({ factor: 'age', points: 0, message: `This token has been around for ${Math.floor(m.ageDays)} days.` });
  }

  // Concentration: one wallet holding a lot can dump on everyone.
  if (m.topHolderPct != null) {
    if (m.topHolderPct >= 50) {
      add('concentration', 30, `The largest token account holds about ${m.topHolderPct.toFixed(0)}% of all tokens. This may be a pool or exchange, not an individual holder.`);
    } else if (m.topHolderPct >= 25) {
      add('concentration', 18, `The largest token account holds about ${m.topHolderPct.toFixed(0)}% of supply — a lot of power in one place.`);
    } else if (m.topHolderPct >= 10) {
      add('concentration', 8, `The largest token account holds about ${m.topHolderPct.toFixed(0)}% of supply.`);
    } else {
      reasons.push({ factor: 'concentration', points: 0, message: 'No single token account dominates the supply.' });
    }
  }

  if (m.topHolderPct == null) add('concentration', 12, 'Largest token account share not found. A large account could be a pool or exchange.');
  if (m.volatility30dPct == null) add('volatility', 8, '30-day volatility not found: insufficient consecutive daily prices.');
  if (m.volume24hUsd == null || !(m.marketCapUsd > 0)) add('volume', 7, '24-hour volume or valuation not found; trading depth could not be compared.');
  if (m.priceChange24hPct == null) add('pump', 5, '24-hour price change not found.');

  // 30-day volatility.
  if (m.volatility30dPct != null) {
    if (m.volatility30dPct >= 15) {
      add('volatility', 20, `The price swings wildly (about ${m.volatility30dPct.toFixed(0)}% typical daily move).`);
    } else if (m.volatility30dPct >= 8) {
      add('volatility', 12, `The price is very volatile (about ${m.volatility30dPct.toFixed(0)}% typical daily move).`);
    } else if (m.volatility30dPct >= 4) {
      add('volatility', 5, `Volatility is elevated (about ${m.volatility30dPct.toFixed(1)}% typical daily move).`);
    }
  }

  // Volume vs market cap: thin trading = easy to manipulate.
  if (m.volume24hUsd != null && m.marketCapUsd) {
    const ratio = m.volume24hUsd / m.marketCapUsd;
    if (ratio < 0.005) {
      add('volume', 12, 'Almost nobody traded this token in the last 24h, so its price is easy to manipulate.');
    } else if (ratio < 0.02) {
      add('volume', 6, 'Trading volume is thin compared with the market cap.');
    }
  }

  // A huge 24h pump on a small token usually ends badly for late buyers.
  if (m.priceChange24hPct != null && m.priceChange24hPct > 100) {
    add('pump', 10, `The price more than doubled in 24h (+${m.priceChange24hPct.toFixed(0)}%). A sudden upward move can reverse.`);
  }

  score = clamp(Math.round(score), 0, 100);
  const level = score >= 55 ? 'red' : score >= 28 || m.liquidityUsd == null ? 'yellow' : 'green';
  reasons.sort((a, b) => b.points - a.points);
  return { score, level, reasons };
}

function fmt(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return n.toFixed(0);
}

// Daily-return volatility (%) from a price series [{t, price}].
export function volatilityFromSeries(series) {
  const prices = series.map((p) => p.price).filter((p) => p > 0);
  if (prices.length !== 31 || series.some((p,i)=>i && Math.floor(p.t/86400000) - Math.floor(series[i-1].t/86400000) !== 1)) return null;
  const returns = [];
  for (let i = 1; i < prices.length; i++) returns.push(Math.log(prices[i] / prices[i - 1]));
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length;
  return Math.sqrt(variance) * 100;
}
