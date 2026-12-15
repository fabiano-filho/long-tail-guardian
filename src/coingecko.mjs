// CoinGecko API client.
//
// With COINGECKO_API_KEY set (Analyst plan key from the Long Tail access
// form) it calls the Pro API. Set COINGECKO_DEMO_KEY=1 for a free demo key.
// Only the explicit demo-longtail query can use the no-key demo. A live
// lookup failure is reported, never replaced. The key is read from the environment only
// and is never sent to the browser.
//
// Data sources (all CoinGecko, server-side):
//   /coins/solana/contract/{address}  resolve address -> coin, price, mcap
//   /coins/{id}                       same by coin id
//   /coins/{id}/market_chart          180d daily history (DCA + volatility)
//   /onchain/networks/solana/tokens/{address}
//                                     real DEX liquidity (total reserve USD),
//                                     onchain price/volume/FDV — also the
//                                     fallback for tokens CoinGecko has not
//                                     listed as coins yet (true long tail)
//   /onchain/networks/solana/tokens/{address}/pools
//                                     pool creation dates -> token age
//   /onchain/networks/solana/pools/{pool}/ohlcv/day
//                                     daily candles for unlisted tokens
// Holder concentration is best-effort via Solana RPC
// (getTokenLargestAccounts / getTokenSupply); it reports the largest token
// account's share, which may be a pool or exchange account, and stays null
// when the RPC is unavailable.

import { demoToken } from './demo.mjs';
import { loadEnv } from './env.mjs';

loadEnv();

const apiKey = process.env.COINGECKO_API_KEY || '';
const isDemoKey = process.env.COINGECKO_DEMO_KEY === '1';
const allowPublicApi = process.env.GUARDIAN_PUBLIC_APIS === '1';
const base =
  (isDemoKey || !apiKey ? 'https://api.coingecko.com/api/v3' : 'https://pro-api.coingecko.com/api/v3');
const solanaRpc = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

export const hasApiKey = Boolean(apiKey);
export const liveMarketEnabled = hasApiKey || allowPublicApi;

async function cg(path) {
  const res = await fetch(`${base}${path}`, {
    headers: {
      accept: 'application/json',
      ...(apiKey ? {[isDemoKey ? 'x-cg-demo-api-key' : 'x-cg-pro-api-key']:apiKey} : {}),
    },
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw Object.assign(new Error('CoinGecko request failed.'), {providerStatus:res.status});
  return res.json();
}

const looksLikeSolanaAddress = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s || '');
const num = (v) => (v == null || v === '' ? null : Number(v));

// Real DEX liquidity + onchain stats for a Solana token address.
async function onchainToken(address, snapshotOnly) {
  const [token, pools] = await Promise.all([
    cg(`/onchain/networks/solana/tokens/${encodeURIComponent(address)}`),
    snapshotOnly ? null : cg(`/onchain/networks/solana/tokens/${encodeURIComponent(address)}/pools?page=1`).catch(() => null),
  ]);
  const a = token?.data?.attributes || {};
  const poolList = (pools?.data || []).filter(p => [p.relationships?.base_token?.data?.id,p.relationships?.quote_token?.data?.id].includes('solana_'+address));
  poolList.sort((a,b)=>(num(b.attributes?.reserve_in_usd)??0)-(num(a.attributes?.reserve_in_usd)??0));
  const created = poolList
    .map((p) => Date.parse(p.attributes?.pool_created_at || ''))
    .filter(t=>Number.isFinite(t)&&t<=Date.now());
  return {
    name: a.name || null,
    symbol: (a.symbol || '').toUpperCase() || null,
    coingeckoCoinId: a.coingecko_coin_id || null,
    priceUsd: num(a.price_usd),
    marketCapUsd: num(a.market_cap_usd) ?? num(a.fdv_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    liquidityUsd: num(a.total_reserve_in_usd),
    ageDays: created.length ? (Date.now() - Math.min(...created)) / 86_400_000 : null,
    topPoolAddress: poolList[0]?.attributes?.address || null,
    priceChange24hPct: num(poolList[0]?.attributes?.price_change_percentage?.h24),
  };
}

// Daily close series from the top pool's OHLCV (for unlisted tokens).
async function poolSeries(poolAddress, address) {
  if (!poolAddress) return [];
  const j = await cg(
    `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/day?aggregate=1&limit=180&currency=usd&token=${encodeURIComponent(address)}`,
  );
  const candles = j?.data?.attributes?.ohlcv_list || [];
  return candles
    .map(([t, , , , close]) => ({ t: t * 1000, price: close }))
    .filter((p) => p.price > 0)
    .sort((x, y) => x.t - y.t);
}

// Largest token account share of supply (%), best-effort via Solana RPC.
async function topHolderPct(address) {
  try {
    const rpc = async (method) => {
      const res = await fetch(solanaRpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [address] }),
        signal: AbortSignal.timeout(6_000),
      });
      const j = await res.json();
      if (j.error) throw new Error(j.error.message || method);
      return j.result?.value;
    };
    const [supply, largest] = await Promise.all([
      rpc('getTokenSupply'),
      rpc('getTokenLargestAccounts'),
    ]);
    const total = supply?.uiAmount;
    const top = largest?.[0]?.uiAmount;
    if (!total || top == null) return null;
    return (top / total) * 100;
  } catch {
    return null; // public RPC rate-limits this call; absence is reported, not hidden
  }
}

// Fetch a token by Solana contract address or by CoinGecko coin id.
// Returns a normalised object; `source` is 'coingecko' or 'demo'.
export async function fetchToken(query, {snapshotOnly=false}={}) {
  if (!liveMarketEnabled && query === 'demo-longtail') return demoToken(query);
  if (!liveMarketEnabled) throw Object.assign(new Error('Cannot conclude: CoinGecko is not configured for real tokens.'), {status:503});
  try {
    const isAddress = looksLikeSolanaAddress(query);
    let coin = null, coinError, onchainError;
    try {
      coin = isAddress
        ? await cg(`/coins/solana/contract/${encodeURIComponent(query)}`)
        : await cg(`/coins/${encodeURIComponent(query)}?localization=false&tickers=false&community_data=false&developer_data=false`);
    } catch (err) {
      coinError=err;
      if (!isAddress) throw err; // unlisted address -> onchain-only path below
    }

    const address = isAddress ? query : coin?.platforms?.solana;
    if(!looksLikeSolanaAddress(address))throw Object.assign(new Error('That CoinGecko ID has no Solana mint.'),{status:422});
    const [onchain, holderPct] = address
      ? await Promise.all([
          onchainToken(address,snapshotOnly).catch(err => { onchainError=err; return null; }),
          snapshotOnly ? null : topHolderPct(address),
        ])
      : [null, null];

    if (!coin && !onchain) {
      if(coinError?.providerStatus===404 && onchainError?.providerStatus===404)
        throw Object.assign(new Error('Cannot conclude: token not found in the CoinGecko listings and on-chain data consulted.'),{status:404});
      throw new Error('CoinGecko data unavailable.');
    }

    let series = [], historySource = null, historyRequestFailed=false, historyResponseReceived=false;
    if (!snapshotOnly && coin?.id) {
      const chart = await cg(`/coins/${encodeURIComponent(coin.id)}/market_chart?vs_currency=usd&days=180&interval=daily`).catch(()=>{historyRequestFailed=true;return null;});
      if(chart)historyResponseReceived=true;
      series = (chart?.prices || []).map(([t, price]) => ({ t, price }));
      if(series.length>=2)historySource='CoinGecko daily market chart, USD';
    }
    if (!snapshotOnly && series.length<2 && onchain?.topPoolAddress) {
      const recovered=await poolSeries(onchain.topPoolAddress,address).catch(()=>{historyRequestFailed=true;return null;});
      if(recovered){historyResponseReceived=true;series=recovered;}
      if(series.length>=2)historySource='CoinGecko daily closes, single on-chain pool, USD';
    }
    const midnight=Math.floor(Date.now()/86400000)*86400000;
    series=series.filter(p=>p.t<midnight);

    const md = coin?.market_data || {};
    const genesis = coin?.genesis_date ? Date.parse(coin.genesis_date) : null;
    return {
      source: 'coingecko',
      id: coin?.id || onchain?.coingeckoCoinId || address,
      name: coin?.name || onchain?.name || 'Unknown token',
      symbol: (coin?.symbol || onchain?.symbol || '').toUpperCase(),
      address: address || query,
      priceUpdatedAt: md.current_price?.usd!=null ? (md.last_updated || coin?.last_updated || null) : null,
      priceUsd: md.current_price?.usd ?? onchain?.priceUsd ?? null,
      marketCapUsd: md.market_cap?.usd ?? onchain?.marketCapUsd ?? null,
      volume24hUsd: md.total_volume?.usd ?? onchain?.volume24hUsd ?? null,
      liquidityUsd: onchain?.liquidityUsd ?? null,
      topHolderPct: holderPct,
      ageDays: genesis
        ? (Date.now() - genesis) / 86_400_000
        : onchain?.ageDays ?? null,
      priceChange24hPct: md.price_change_percentage_24h ?? onchain?.priceChange24hPct ?? null,
      historySource,
      historyUnavailable: !historyResponseReceived && historyRequestFailed,
      ageBasis: genesis ? 'coin genesis date' : onchain?.ageDays!=null ? 'oldest returned pool (proxy)' : null,
      series,
    };
  } catch (err) {
    if(err.status)throw err;
    if(err.providerStatus===404)throw Object.assign(new Error('Cannot conclude: token not found in CoinGecko.'),{status:404});
    throw Object.assign(new Error('Cannot conclude: CoinGecko data is temporarily unavailable.'),{status:503});
  }
}

export function snapshotOf(token) {
  return {
    t: Date.now(),
    source: token.source,
    priceUsd: token.priceUsd,
    liquidityUsd: token.liquidityUsd,
    volume24hUsd: token.volume24hUsd,
  };
}
