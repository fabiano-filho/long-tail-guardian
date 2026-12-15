// Honest DCA (dollar-cost averaging) simulator.
//
// Given a real price series and a recurring buy, it reports not only the
// final result but also the worst moment along the way: the lowest portfolio
// value, the worst unrealised loss, and the maximum drawdown. No cherry-picked
// start dates, no hiding the downside — that honesty is the point of the track.
//
// series: [{ t: epochMs, price }] sorted ascending.
// options: { amountPerBuy, intervalDays }

export function simulateDca(series, { amountPerBuy = 100, intervalDays = 7, monthly = false } = {}) {
  const byDay = new Map();
  for(const p of [...series].sort((a,b)=>a.t-b.t)) if(Number.isFinite(p.t)&&Number.isFinite(p.price)&&p.price>0){const t=Math.floor(p.t/86400000)*86400000;byDay.set(t,{t,price:p.price});}
  const points = [...byDay.values()];
  if (points.length < 2) throw new Error('Not enough daily prices to simulate this token.');
  if(points.some((p,i)=>i && p.t-points[i-1].t!==86400000))throw new Error('Daily price history has gaps; the simulator will not invent prices.');
  if (!(Number.isFinite(amountPerBuy) && amountPerBuy > 0 && amountPerBuy <= 10000000)) throw new Error('amountPerBuy must be positive');
  if (!(Number.isInteger(intervalDays) && intervalDays >= 1 && intervalDays <=180)) throw new Error('intervalDays must be at least 1');

  const intervalMs = intervalDays * 24 * 60 * 60 * 1000;
  const buys = [];
  let nextBuyAt = points[0].t;
  let units = 0;
  let invested = 0;

  // Portfolio value at every point in the series (after any buy that day).
  const curve = [];
  for (const p of points) {
    if (p.t >= nextBuyAt) {
      const bought = amountPerBuy / p.price;
      units += bought;
      invested += amountPerBuy;
      buys.push({ t: p.t, price: p.price, amount: amountPerBuy, units: bought });
      if(monthly){
        const first=new Date(points[0].t);
        const month=first.getUTCMonth()+buys.length;
        const year=first.getUTCFullYear();
        const end=new Date(Date.UTC(year,month+1,0)).getUTCDate();
        nextBuyAt=Date.UTC(year,month,Math.min(first.getUTCDate(),end));
      }else nextBuyAt = p.t + intervalMs;
    }
    if (invested > 0) {
      curve.push({ t: p.t, price: p.price, invested, value: units * p.price });
    }
  }

  if(buys.length < 2) throw new Error('Not enough history for two recurring purchases at this interval.');

  const last = curve[curve.length - 1];
  const finalValue = last.value;
  const pnl = finalValue - invested;
  const pnlPct = invested ? (pnl / invested) * 100 : 0;

  // Worst moment: lowest value relative to what had been invested by then.
  let worst = curve[0];
  for (const c of curve) {
    if (c.value - c.invested < worst.value - worst.invested) worst = c;
  }

  // Unitized drawdown removes deposits from returns; adding cash cannot mask losses.
  let peak = -Infinity;
  let maxDrawdownPct = 0;
  let drawdownTrough = null;
  for (const c of curve) {
    if (c.price > peak) peak = c.price;
    const dd = peak > 0 ? ((peak - c.price) / peak) * 100 : 0;
    if (dd > maxDrawdownPct) {
      maxDrawdownPct = dd;
      drawdownTrough = c;
    }
  }

  // Buy-and-hold comparison: same total invested all at the first price.
  const lumpUnits = invested / points[0].price;
  const lumpFinalValue = lumpUnits * points[points.length - 1].price;

  return {
    buys,
    start: points[0].t,
    end: last.t,
    minimumValue: round(Math.min(...curve.map(c=>c.value))),
    buyCount: buys.length,
    totalInvested: round(invested),
    units,
    finalValue: round(finalValue),
    pnl: round(pnl),
    pnlPct: round(pnlPct),
    worst: {
      t: worst.t,
      invested: round(worst.invested),
      value: round(worst.value),
      pnl: round(worst.value - worst.invested),
      pnlPct: round(worst.invested ? ((worst.value - worst.invested) / worst.invested) * 100 : 0),
    },
    maxDrawdownPct: round(maxDrawdownPct),
    drawdownTroughT: drawdownTrough ? drawdownTrough.t : null,
    lumpSum: { finalValue: round(lumpFinalValue), pnl: round(lumpFinalValue - invested) },
    curve: curve.map((c) => ({ t: c.t, invested: round(c.invested), value: round(c.value) })),
  };
}

const round = (n) => Math.round(n * 100) / 100;
