# Long Tail Guardian

How much could you get if you sold this token? Long Tail Guardian uses CoinGecko price history to simulate a sample investment in a Solana token and asks Jupiter for a current estimate for selling that many tokens. It never connects to a wallet, builds a trade or places an order.

## Run locally from a clean clone

Use Node.js 22 or newer and npm. No dependencies to install.

```sh
git clone https://github.com/fabiano-filho/long-tail-guardian.git
cd long-tail-guardian
npm test
GUARDIAN_READ_ONLY=1 npm start
```

Open http://127.0.0.1:3000 and select **Try sample data** to see the simulation without credentials. This clearly labeled synthetic sample has no sale quote. On Windows PowerShell, replace the last line with `$env:GUARDIAN_READ_ONLY='1'; npm start`.

### Try BONK with live data

1. Copy `.env.example` to `.env` and fill in `COINGECKO_API_KEY` and `JUPITER_API_KEY` server-side. Use `COINGECKO_DEMO_KEY=1` only for a CoinGecko Demo key; some history endpoints may be unavailable on that plan. Keep `.env` out of Git, screenshots and video.
2. Start or restart with `npm start`. Keep `GUARDIAN_READ_ONLY=1` in `.env` so the legacy single-user watchlist is disabled.
3. Click **Try with BONK**. No address or wallet is needed. For a different token, paste its Solana address and click **Check exit**.
4. The main number is a time-stamped sale estimate in USDC for the simulated token amount, not a trade or money received. Below it, the app separates the total you would have put in (US$100 every 7 days) from the theoretical value at the last completed daily price. The chart compares contributions and position value; it does not plot the quote.

If Jupiter is unavailable or finds no route, the app keeps available history and offers **Try again** or **Check another token**. It does not conclude that the token cannot be sold. Missing history and an unavailable data source are separate states. The difference between a historical-price estimate in USD and a current route quote in USDC is not slippage.

## Data sources

- **CoinGecko:** token identity, observed pools/liquidity, market snapshot and historical daily USD prices. On-chain OHLCV fallback refers to an observed pool, not all venues.
- **Solana:** mint identity and token units via RPC; token-account context where available.
- **Jupiter Metis:** read-only estimate from available Solana routes to USDC for the requested size. No wallet, signing or swap.
- **Simulation:** completed UTC daily observations only; missing days are not fabricated. No fees, taxes or return forecast. Optional risk signals are heuristic and do not certify safety.

See [the Consumer Apps demo checklist](docs/hackathon.md). No public demo or submission is assumed by these instructions.
