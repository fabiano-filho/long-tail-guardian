import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {demoToken} from '../src/demo.mjs';
import {WatchStore} from '../src/watch.mjs';

async function start(t,{live=false,lookup=async q=>demoToken(q)}={}){
  const server=createApp({live,lookup,readOnly:false,watch:new WatchStore()});
  await new Promise((r,j)=>server.listen(0,'127.0.0.1',r).once('error',j));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  return (route,method='GET',body)=>fetch(base+route,{method,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
}
test('home and three modules work in demo mode, including removal',async t=>{
  const req=await start(t);
  assert.match(await (await req('/')).text(),/Long Tail Guardian/);
  assert.equal((await (await req('/api/status')).json()).demo,true);
  const risk=await (await req('/api/token?q=demo-longtail')).json();
  assert.equal(risk.source,'demo');
  assert.ok(risk.risk.reasons.length>=3);
  assert.equal((await (await req('/api/dca?q=demo-longtail&amount=100&intervalDays=7')).json()).buyCount,26);
  const {item}=await (await req('/api/watch','POST',{q:'demo-longtail'})).json();
  assert.equal((await (await req('/api/watch/check','POST')).json()).results.length,1);
  assert.equal((await (await req('/api/watch','DELETE',{key:item.key})).json()).removed,true);
  assert.deepEqual((await (await req('/api/watch')).json()).items,[]);
});
test('does not expose files or accept malformed requests',async t=>{
  const req=await start(t);
  assert.equal((await req('/.env')).status,404);
  assert.equal((await req('/api/token?q=https%3A%2F%2Finvalid.test')).status,400);
  assert.equal((await req('/api/dca?q=demo-longtail&amount=Infinity')).status,400);
  assert.equal((await req('/api/dca?q=demo-longtail&intervalDays=1.2')).status,400);
});
test('live watch keeps prior observation when provider falls back to demo',async t=>{
  let call=0;
  const req=await start(t,{live:true,lookup:async q=>({...demoToken(q),source:call++?'demo':'coingecko',priceUsd:call>1?.001:1})});
  const r=await req('/api/watch','POST',{q:'demo-longtail'});
  assert.equal(r.status,200);
  const checks=await (await req('/api/watch/check','POST')).json();
  assert.match(checks.results[0].error,/previous baseline kept/);
  const items=await (await req('/api/watch')).json();
  assert.equal(items.items[0].lastSnapshot.priceUsd,1);
  assert.deepEqual(items.items[0].alerts,[]);
});
