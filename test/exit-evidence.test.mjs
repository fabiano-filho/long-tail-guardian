import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {quoteExit,toRawUnits} from '../src/exit-quote.mjs';
import {demoToken} from '../src/demo.mjs';
import {WatchStore} from '../src/watch.mjs';

const mint='DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const usdc='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const day=86400000;
const now=()=>new Date('2026-12-09T02:00:00.000Z');

async function start(t,config){
  const server=createApp({live:true,watch:new WatchStore(),...config});
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  return path=>fetch('http://127.0.0.1:'+server.address().port+path);
}

const data=prices=>({source:'coingecko',address:mint,name:'Fixture token',symbol:'FIX',historySource:'Fixture daily series',series:prices.map((price,i)=>({t:i*day,price}))});
const snapshot={status:'quoted',quantity:'17.5',estimatedUsdc:'480',checkedAt:now().toISOString(),coverage:'Jupiter Metis test fixture'};
test('HTTP: historical $700 and current exact-size 480 USDC remain distinct',async t=>{
  const req=await start(t,{lookup:async()=>data([10,20,40]),exitQuote:async ({mint:m,units})=>{
    assert.equal(m,mint);assert.equal(units,17.5);return snapshot;
  }});
  const d=await (await req('/api/dca?q='+mint+'&intervalDays=1')).json();
  assert.equal(d.finalValue,700);assert.equal(d.end,2*day);
  assert.equal(d.historyStatus,'available');
  assert.equal(d.quoteSizeBasis,'simulated-position');
  assert.deepEqual(d.exit,snapshot);
});
test('HTTP: short history refuses a one-buy backtest but can show an independent quote',async t=>{
  const req=await start(t,{lookup:async()=>data([10,20]),exitQuote:async ({units})=>{
    assert.equal(units,'17.5');return snapshot;
  }});
  const d=await (await req('/api/dca?q='+mint+'&intervalDays=7&exitUnits=17.5')).json();
  assert.equal(d.historyStatus,'insufficient-history');
  assert.match(d.historyIssue,/two recurring purchases/);
  assert.equal(d.buyCount,undefined);assert.equal(d.finalValue,undefined);
  assert.equal(d.quoteSizeBasis,'user-entered');
  assert.deepEqual(d.exit,snapshot);
  const risk=await (await req('/api/token?q='+mint)).json();
  assert.equal(risk.risk,null);
});
test('HTTP: API fallback cannot leak a simulated score or DCA for a real token',async t=>{
  const req=await start(t,{lookup:async q=>demoToken(q),exitQuote:async()=>assert.fail('Cannot quote synthetic units')});
  for(const path of ['/api/token','/api/dca']){
    const res=await req(path+'?q='+mint);
    assert.equal(res.status,503);
    const j=await res.json();
    assert.deepEqual(Object.keys(j),['error']);
    assert.match(j.error,/Cannot conclude/);
  }
});
test('HTTP: route failure does not erase historical result or imply token-wide exit failure',async t=>{
  const req=await start(t,{lookup:async()=>data([10,20,40]),exitQuote:async()=>({status:'no-route',reason:'No quote found in the routes consulted.'})});
  const d=await (await req('/api/dca?q='+mint+'&intervalDays=1')).json();
  assert.equal(d.finalValue,700);assert.equal(d.exit.status,'no-route');assert.equal(d.exit.estimatedUsdc,undefined);
});
test('HTTP: a real query without keys cannot fall through to the explicit sample',async t=>{
  const req=await start(t,{live:false,lookup:async q=>demoToken(q)});
  assert.equal((await req('/api/token?q='+mint)).status,503);
  assert.equal((await (await req('/api/token?q=demo-longtail')).json()).source,'demo');
});
test('quote client: exact tokens, quote-only GET, source, timestamp, no key to RPC',async()=>{
  const calls=[];
  const request=async(url,opt)=>{
    calls.push([url,opt]);
    if(opt.method==='POST')return Response.json({result:{value:{decimals:5}}});
    return Response.json({inputMint:mint,outputMint:usdc,inAmount:'1750000',outAmount:'480000000',swapMode:'ExactIn',routePlan:[{}]});
  };
  const r=await quoteExit({mint,units:'17.500009'},{request,key:'test-only',now});
  assert.equal(toRawUnits('17.500009',5),'1750000');
  assert.equal(r.quantity,'17.5');assert.equal(r.estimatedUsdc,'480');assert.equal(r.checkedAt,now().toISOString());
  assert.match(r.coverage,/Jupiter Metis/);
  assert.equal(calls[0][1].headers['x-api-key'],undefined);
  const url=new URL(calls[1][0]);assert.equal(url.pathname,'/swap/v1/quote');assert.equal(url.searchParams.get('amount'),'1750000');
  assert.equal(calls[1][1].method,undefined);assert.ok(!JSON.stringify(r).includes('test-only'));
});
test('quote client: unknown errors and mismatched sizes are never validated quotes',async()=>{
  const call=body=>quoteExit({mint,units:'17.5'},{
    now,key:'test-only',request:async(_url,opts)=>opts.method==='POST'?Response.json({result:{value:{decimals:5}}}):body(),
  });
  assert.equal((await call(()=>Response.json({errorCode:'NO_ROUTES_FOUND'},{status:400}))).status,'no-route');
  assert.equal((await call(()=>Response.json({errorCode:'Unauthorized'},{status:401}))).status,'unavailable');
  assert.equal((await call(()=>Response.json({inputMint:mint,outputMint:usdc,inAmount:'1',outAmount:'480000000',swapMode:'ExactIn',routePlan:[{}]}))).status,'unavailable');
});
test('HTTP: historical provider failure is distinguishable from short history',async t=>{
  const req=await start(t,{lookup:async()=>({...data([]),historyUnavailable:true})});
  const d=await (await req('/api/dca?q='+mint)).json();
  assert.equal(d.historyStatus,'unavailable');assert.equal(d.finalValue,undefined);
  assert.equal((await (await req('/api/token?q='+mint)).json()).riskStatus,'history-unavailable');
});

test('read-only runtime removes watch reads and writes and disables the reported interval',async t=>{
  const req=await start(t,{readOnly:true,interval:5});
  const s=await (await req('/api/status')).json();
  assert.equal(s.readOnly,true);
  assert.equal(s.watchIntervalMinutes,0);
  assert.equal((await req('/api/watch')).status,404);
  assert.equal((await req('/api/watch/check')).status,404);
});

test('separate exact-size quotes floor atomic units and preserve full quote on partial failure',async()=>{
  const inputs=[];
  const request=async url=>{
    if(!url.includes('jup.ag'))return Response.json({result:{value:{decimals:2}}});
    const inAmount=new URL(url).searchParams.get('amount');
    inputs.push(inAmount);
    if(inAmount==='50')throw new Error('offline');
    return Response.json({inputMint:mint,outputMint:usdc,inAmount,swapMode:'ExactIn',routePlan:[{}],outAmount:'1250000'});
  };
  const out=await quoteExit({mint,units:'1.01',compare:true},{request,allowPublic:true,now});
  assert.deepEqual(inputs,['101','25','50','75']);
  assert.equal(out.estimatedUsdc,'1.25');
  assert.deepEqual(out.fractions.map(r=>r.status),['quoted','unavailable','quoted']);
  assert.equal(out.fractions[1].estimatedUsdc,undefined);
});

function recoveryFixture(rejectProbe=false){
  return async url=>{
    if(!url.includes('jup.ag'))return Response.json({result:{value:{decimals:2}}});
    const inAmount=new URL(url).searchParams.get('amount');
    if(rejectProbe&&inAmount==='6000')throw new Error('provider unavailable');
    return Response.json({inputMint:mint,outputMint:usdc,inAmount,swapMode:'ExactIn',routePlan:[{}],outAmount:String(BigInt(inAmount)*20000n)});
  };
}
test('recovery only uses a verified Jupiter quote and conserves token units',async()=>{
  const q=await quoteExit({mint,units:'100',compare:true,target:120},{request:recoveryFixture(),allowPublic:true,now});
  assert.deepEqual(q.recovery,{quantity:'60',remaining:'40',percent:60,estimatedUsdc:'120',checkedAt:now().toISOString()});
});
test('failed recovery probe falls back to the smallest verified covering quote',async()=>{
  const q=await quoteExit({mint,units:'100',compare:true,target:120},{request:recoveryFixture(true),allowPublic:true,now});
  assert.equal(q.recovery.quantity,'75');
  assert.equal(q.recovery.estimatedUsdc,'150');
  assert.equal(q.estimatedUsdc,'200');
});
test('no partial recovery claim for a loss, exact break-even needs the whole position',async()=>{
  for(const target of [200,201]){
    const q=await quoteExit({mint,units:'100',compare:true,target},{request:recoveryFixture(),allowPublic:true,now});
    if(target===201)assert.equal(q.recovery,undefined);
    else assert.equal(q.recovery.remaining,'0');
  }
});
test('API applies requested history, cadence and cents, rejecting invalid inputs',async t=>{
  const call=await start(t,{readOnly:true});
  const base='/api/analyze?q=demo-longtail';
  const d=await (await call(base+'&amount=12.34&intervalDays=1&period=30')).json();
  assert.equal(d.buyCount,30);assert.equal(d.totalInvested,370.2);
  assert.equal(d.curve.length,30);assert.equal(d.exit.status,'unavailable');
  for(const query of ['amount=0.001','period=5','intervalDays=1.2','amount=Infinity'])
    assert.equal((await call(base+'&'+query)).status,400);
});
