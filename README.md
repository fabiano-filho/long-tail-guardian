# Long Tail Guardian

**How much of your recurring purchases could you get back today?**

[Open the live app](https://review--long-tail-guardian-preview.netlify.app) · [Consumer Apps track](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data)

Choose **Try with BONK**. Guardian reconstructs weekly purchases and asks Jupiter for the proceeds of selling that exact position. Open **Compare sale sizes** to see equivalent payments and smaller sale quotes. No wallet, signing, orders or transfers.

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

## Try three scenarios

1. Start with BONK at $100 weekly for 180 days. Compare the full quote with contributions. If proceeds are short, Guardian calculates the percentage increase in sale proceeds needed to break even.
2. Open **Edit simulation**, change the window to 30 days and choose BODEN. When a full quote covers the target, Guardian checks up to two extra sizes and shows the smallest verified sale among the quotes that cover it. Results move with the market. There is no guarantee of a minimum or execution.
3. Drag across the time machine or move the slider with the keyboard. Best and worst are ranked by dollar profit or loss after deposits. Save a PNG, or share it on supported devices.

Choose a preset or enter USD to the cent. Daily and weekly plans use 30, 90 or 180 available observations. Calendar months use 90 or 180, clamping to the last day of shorter months. At least two purchases are required. The dates shown are the actual data range.

## How CoinGecko API is used

CoinGecko resolves the token, supplies the USD snapshot and daily market chart, and provides pool data. For unlisted tokens the fallback uses a single observed pool’s daily OHLCV. We use up to 180 days before today UTC, reject gaps and show actual dates and purchase count. At each purchase the chosen amount divided by the daily price adds tokens to the position. The chart ends at the last completed observation.

## How Solana is used

Solana RPC verifies mint decimals. Guardian rounds down to whole atomic units and checks the input mint, amount, output mint and route of each exact-input Jupiter Metis quote to Solana USDC. Partial sales are independent alternatives. Missing quotes stay unavailable. The app never builds a transaction.

## Reading the receipt

- Recovery = quoted USDC divided by simulated contributions, assuming 1 USDC ≈ $1. Equivalent payments use the selected amount.
- Market change = current CoinGecko value of the quoted units minus contributions. Quote difference = Jupiter proceeds minus that market value. We show the comparison only with a CoinGecko timestamp within five minutes of the quote. Timing, venue prices, fees and liquidity can all matter.
- No network fees, purchase costs or taxes are modeled. Quotes can expire. Risk signals are heuristic. Educational use only.

## December build

During Long Tail we built the recurring purchase simulation, mobile recovery receipt, break-even quotes, time machine, PNG export, size comparison and read-only Netlify endpoint. The earlier watchlist is disabled on the hosted version.

<img src="docs/screens/start.png" width="300" alt="Choose a Solana token"> <img src="docs/screens/bonk.png" width="300" alt="Historical BONK demo capture with independent Jupiter quotes">

[BODEN recovery estimate](docs/screens/recovery.png) · [Exported result card](docs/screens/card.png) · [Demo guide](docs/hackathon.md)
