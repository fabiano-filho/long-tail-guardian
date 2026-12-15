# Long Tail Guardian

**If you put in $100 a week, how much could you get back today?**

[Open the live app](https://review--long-tail-guardian-preview.netlify.app) · [Consumer Apps track](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data)

Choose **Try with BONK**. Guardian reconstructs weekly purchases and asks Jupiter for the proceeds of selling that exact position. Read the result in weekly payments recovered, then compare smaller sales. No wallet, signing, orders or transfers.

## Run locally

Node.js 22+ and npm. No dependencies to install.

~~~sh
git clone https://github.com/fabiano-filho/long-tail-guardian.git
cd long-tail-guardian
npm test
npm start
~~~

Open http://127.0.0.1:3000. **Try sample data** runs without credentials. The fictional example shows a historical value only. It never fabricates a Jupiter quote.

For live data copy .env.example to .env, enter your CoinGecko Analyst key as COINGECKO_API_KEY and restart. Keep GUARDIAN_READ_ONLY=1. GUARDIAN_PUBLIC_APIS=1 permits keyless Jupiter requests subject to limits. Set JUPITER_API_KEY for authenticated access. For a CoinGecko Demo key set COINGECKO_DEMO_KEY=1. Keep all keys on the server. The Netlify function exposes only GET /api/status and GET /api/analyze.

## How CoinGecko API is used

CoinGecko resolves the token, supplies the USD snapshot and daily market chart, and provides pool data. For unlisted tokens the fallback uses a single observed pool’s daily OHLCV. We use up to 180 days before today UTC, reject gaps and show actual dates and purchase count. Each week $100 divided by the daily price adds tokens to the position. The chart ends at the last completed observation.

## How Solana is used

Solana RPC verifies mint decimals. Guardian rounds down to whole atomic units and checks the input mint, amount, output mint and route of each exact-input Jupiter Metis quote to Solana USDC. Partial sales are independent alternatives. Missing quotes stay unavailable. The app never builds a transaction.

## Reading the receipt

- Recovery = quoted USDC divided by simulated contributions, assuming 1 USDC ≈ $1. One weekly payment represents $100.
- Market change = current CoinGecko value of the quoted units minus contributions. Quote difference = Jupiter proceeds minus that market value. We show the comparison only with a CoinGecko timestamp within five minutes of the quote. Timing, venue prices, fees and liquidity can all matter.
- No network fees, purchase costs or taxes are modeled. Quotes can expire. Risk signals are heuristic. Educational use only.

## December build

During Long Tail we built the recurring purchase simulation, mobile recovery receipt, size comparison and read-only Netlify endpoint. The earlier watchlist is disabled on the hosted version.

<img src="docs/screens/start.png" width="300" alt="Choose a Solana token"> <img src="docs/screens/bonk.png" width="300" alt="Historical BONK demo capture with independent Jupiter quotes">

[Desktop result](docs/screens/desktop.png) · [Fictional sample](docs/screens/sample.png) · [Demo guide](docs/hackathon.md)
