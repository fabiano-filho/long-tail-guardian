# Long Tail Guardian

A risk lens, historical simulator and watch agent for Solana's long-tail tokens. Built for the [CoinGecko × Superteam Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail). It never connects to a wallet or places a trade.

## Run locally

Requirements: Node.js 22+ and npm. No third-party dependencies.

```sh
npm start
npm test
```

Open http://127.0.0.1:3000. With no key, the app uses clearly labeled, deterministic demo data. For live data, copy `.env.example` to `.env` and set `COINGECKO_API_KEY` locally. The default targets the Pro API; for a CoinGecko Demo API key, also set `COINGECKO_DEMO_KEY=1` (some history endpoints may be unavailable). Keep `.env` out of Git, screenshots, and videos.

1. **Risk check:** enter a Solana mint or a lowercase CoinGecko ID such as `bonk`. Read the reasons, not just the color. Missing observations raise the heuristic risk score. A green result is not proof of safety. An observed pool's age is a proxy, not proof of mint age. The largest Solana token account may be an exchange, pool or other custody account; unavailable concentration is not zero.
2. **DCA:** choose a dollar amount and whole calendar-day interval. Purchases occur at available daily observations from the first through the last date; a series with gaps is rejected rather than fabricated. Compare final value, minimum portfolio value, worst unrealized dollar loss, and the drawdown after removing the effect of deposits. The one-time-buy comparison uses the same total cash on day one. USD, no fees/slippage/taxes, not a return forecast.
3. **Watch agent:** add a token, then choose **Check now**. It checks liquidity drops, volume spikes/collapses and price moves. By default checks are manual; `WATCH_INTERVAL_MINUTES=15` enables background checks while the server is running (5–1440 minutes). Recent alerts and observations persist to the local JSON file. No Telegram integration or promise of continuous operation.

## What CoinGecko powers

| Feature | Server-side data |
|---|---|
| Resolve a Solana mint or a CoinGecko ID | `/coins/solana/contract/{mint}`, `/coins/{id}` |
| Liquidity and on-chain market snapshot | `/onchain/networks/solana/tokens/{mint}` |
| Historical volatility and DCA for listed tokens | `/coins/{id}/market_chart` in USD |
| Observed pool age and history for unlisted mints | `/onchain/networks/solana/tokens/{mint}/pools` and `/onchain/networks/solana/pools/{pool}/ohlcv/day`, requesting the correct token side in USD |
| Largest token account share | Separate Solana RPC call, when available; not a market data source |

If CoinGecko cannot resolve a live query, risk or simulation may return a labeled demo, not a made-up real result. Watch checks never replace a real snapshot with a demo. OHLCV fallback reflects one observed pool, not all venues. The current UTC day's partial observation is excluded from historical calculations.

## Operator notes

The app binds to loopback by default; the watchlist is single-user and not protected by logins. Do not expose it publicly without authentication, rate limits, and per-user storage. Use a persistent data volume for a managed single-user deployment. Keep the CoinGecko key server-side. Automated checks contact CoinGecko and consume API quota. No coins or payment credentials are needed.

See [the recording checklist and draft submissions](docs/hackathon.md) for the remaining hackathon work.
