import {test} from 'node:test';
import assert from 'node:assert/strict';

test('on-chain-only quote token uses its own price series and never leaks the API key',async t=>{
  const previous=process.env.COINGECKO_API_KEY;
  process.env.COINGECKO_API_KEY='fixture-key-not-real';
  t.after(()=>previous===undefined?delete process.env.COINGECKO_API_KEY:(process.env.COINGECKO_API_KEY=previous));
  const mint='DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  const pool='So11111111111111111111111111111111111111112';
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push({url,opts});
    if(url.includes('solana.com')) return Response.json({error:{message:'fixture: RPC unavailable'}});
    if(url.includes('/coins/solana/contract/'))return new Response(null,{status:404});
    if(url.endsWith('/pools?page=1'))return Response.json({data:[{attributes:{address:pool,pool_created_at:'2025-01-01T00:00:00Z'},relationships:{base_token:{data:{id:'solana_'+pool}},quote_token:{data:{id:'solana_'+mint}}}}]});
    if(url.includes('/ohlcv/day'))return Response.json({data:{attributes:{ohlcv_list:[[1735776000,1,1,1,2],[1735689600,1,1,1,1]]}}});
    return Response.json({data:{attributes:{name:'Fixture token',symbol:'fix',price_usd:'2',total_reserve_in_usd:'120000',volume_usd:{h24:'10000'}}}});
  });
  const {fetchToken}=await import('../src/coingecko.mjs');
  const token=await fetchToken(mint);
  assert.equal(token.source,'coingecko');
  assert.equal(token.address,mint);
  assert.equal(token.liquidityUsd,120000);
  assert.equal(token.topHolderPct,null);
  assert.deepEqual(token.series.map(p=>p.price),[1,2]);
  const route=calls.find(c=>c.url.includes('/ohlcv/day')).url;
  assert.equal(new URL(route).searchParams.get('token'),mint);
  assert.equal(new URL(route).searchParams.get('currency'),'usd');
  assert.ok(calls.filter(c=>c.url.includes('solana.com')).every(c=>!c.opts.headers['x-cg-pro-api-key']));
  assert.ok(!JSON.stringify(token).includes('fixture-key'));
});

test('live CoinGecko failure returns unavailable rather than a synthetic token',async t=>{
  const previous=process.env.COINGECKO_API_KEY;
  process.env.COINGECKO_API_KEY='fixture-key-not-real';
  t.after(()=>previous===undefined?delete process.env.COINGECKO_API_KEY:(process.env.COINGECKO_API_KEY=previous));
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
  const {fetchToken}=await import('../src/coingecko.mjs?unavailable-test');
  await assert.rejects(fetchToken('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'),{status:503,message:/temporarily unavailable/});
});
