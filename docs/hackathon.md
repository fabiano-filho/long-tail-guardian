# Hackathon demo and submission drafts

## Recording checklist

- Start with a live CoinGecko key configured on the server. Do not show the setup terminal, environment, or headers on camera.
- Consumer: enter BONK, point out the market source, liquidity, missing-factor explanations and why the result is not a scam verdict. Repeat with a verified on-chain-only mint if the feed has enough data.
- Trading: run $100 every seven days on a real series; show the UTC window, contributions, lowest value, worst open loss, drawdown and equal-capital lump sum. Explain that these are historical observations without execution costs.
- Agents: save a live mint, run a check, and restart to show persistence. If no anomaly occurs, report that honestly. An isolated labeled test fixture can demonstrate an alert, but do not present it as a live market event.
- End with the repository link. Do not submit before review.

## Consumer Apps

Long Tail Guardian gives Solana users an explainable risk check before they make up their minds about a token. It resolves a mint or CoinGecko ID, shows liquidity and trading activity, and highlights which facts could not be verified. The score is a heuristic, not a scam verdict; a low score never certifies safety.

## Trading & Financial Markets

The DCA simulator replays equal-dollar purchases over CoinGecko's daily USD history and compares them with putting the same total amount in on day one. It shows final value and the part that is easy to miss: lowest portfolio value, worst unrealized loss and cash-flow-adjusted drawdown. Gaps in history are reported instead of being filled with invented prices.

## AI Agents

The watch agent stores the last good market snapshot, then independently compares the next CoinGecko observation against it. Deterministic rules flag severe liquidity losses, volume shifts and price changes and explain the trigger. Scheduled checks are optional; observations and recent alerts survive restart. Demo data never becomes a real baseline. No LLM is used in this MVP.
