import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {createApp} from '../server.mjs';
import {WatchStore} from '../src/watch.mjs';

test('UI script submits the real HTTP flow and renders separate results and the negative states',async t=>{
  const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
  const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  const els=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,{
    id, value:'', hidden:false, textContent:'', innerHTML:'',
    classList:{toggle(){}}, addEventListener(name,handler){this[name]=handler;},
    querySelector(){return {disabled:false};}, setAttribute(){}, removeAttribute(){}, focus(){},
    getContext(){return {setTransform(){},fillText(){},arc(){},fill(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};},
    width:840,height:250
  }]));
  for(const id of ['retry-quote','retry-note','sample-instead'])els.set(id,{
    textContent:'',addEventListener(name,fn){this[name]=fn;}
  });
  let failBodenLookup=false;
  const good='DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
  const young='9VQHwQ96xJrYM2QBEfDpJ2T6HJTYvN4s3vdX5Yq3EyvV';
  const fail='6258SSHYUHRP5tPixKfQnoNPbveoYTKTqKktcn7pPEyA';
  const app=createApp({live:true,readOnly:true,watch:new WatchStore(),lookup:async q=>{
    if(q===fail||failBodenLookup)throw Object.assign(new Error('Cannot conclude: CoinGecko data is temporarily unavailable.'),{status:503});
    return {source:'coingecko',address:q,name:'Recorded test fixture',historySource:'Deterministic fixture',
      series:(q===young?[10,20]:Array.from({length:32},(_,i)=>10+i)).map((price,i)=>({t:Date.UTC(2026,10,1+i),price}))};
  },exitQuote:async ({mint,units})=>mint===good?({status:'quoted',quantity:String(units),estimatedUsdc:'480',
    checkedAt:'2026-12-09T02:00:00.000Z',coverage:'Jupiter Metis routes on Solana → USDC only'}):({status:'no-route',quantity:String(units)})});
  await new Promise(r=>app.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>app.close(r)));
  const base='http://127.0.0.1:'+app.address().port;
  runInNewContext(source,{document:{getElementById:id=>els.get(id)},URLSearchParams,
    fetch:(route,opts)=>fetch(base+route,opts)});
  const $=id=>els.get(id);
  const check=async(q)=>{
    $('analyze-q').value=q;
    await $('analyze-form').submit({preventDefault(){}});
    return $('analyze-result').innerHTML;
  };
  assert.match(html,/How much could you get if you sold this token\?/);
  assert.match(html,/Try with BONK.*Use a token address/s);
  await $('example-bonk').click();
  const both=$('analyze-result').innerHTML;
  assert.match(both,/<details class="quote-info"><summary>Quote details/);
  assert.match(both,/<details class="routes"><summary>Compare sale sizes/);
  assert.match(both,/To break even · \+4.2%/);
  assert.match(both,/No trade made/);assert.match($('analysis-details').innerHTML,/RISK CONTEXT.*Why this verdict/);assert.equal($('chart-section').open,false);
  assert.match(both,/Estimated sale.*Simulated buys.*Last daily value/);
  assert.match(both,/480 <small>USDC/);assert.match(both,/96.0% of your money back/);assert.match(both,/No verified market price/);
  assert.match(both,/Nothing was sold.*USDC is a digital currency designed to track the US dollar/);
  assert.match(both,/US\$100 every 7 days/);
  assert.match(both,/For about [0-9.,]+ tokens/);assert.match(both,/2026-12-09 · 02:00 UTC/);assert.match(both,/Metis/);
  assert.equal($('chart-section').hidden,false);
  assert.equal($('trend').hidden,false);
  const noRoute=await check('3psH1Mj1f7yUfaD5gh6Zj7epE8hhrMkMETgv5TshQA4o');
  assert.match(noRoute,/No quote found on the routes we checked/);
  assert.doesNotMatch(noRoute,/cannot sell/);
  assert.match(noRoute,/This doesn’t mean the token can’t be sold.*Try again/);
  failBodenLookup=true;
  await $('retry-quote').click();
  assert.equal($('analyze-result').innerHTML,noRoute);
  assert.equal($('trend').hidden,false);
  assert.match($('retry-note').textContent,/last simulation is shown/);
  failBodenLookup=false;
  const partial=await check(young);
  assert.match(partial,/Not enough price history/);
  assert.doesNotMatch(partial,/risk points|Simulated buys|480/);
  assert.equal($('chart-section').hidden,true);
  assert.equal($('trend').hidden,true);
  const unavailable=await check(fail);
  assert.match(unavailable,/Live data is unavailable/);
  assert.doesNotMatch(unavailable,/DEMO|480|Simulated buys/);
  assert.equal($('chart-section').hidden,true);
  assert.equal($('trend').hidden,true);
  assert.match(unavailable,/Try the sample instead/);
  await $('sample-instead').click();
  const sample=$('analyze-result').innerHTML;
  assert.match(sample,/Estimated value at the last daily price · sample only.*<strong>\$[\d,.]+<\/strong>/);
  assert.match(sample,/Fictional example.*not a sale quote/);
  assert.doesNotMatch(sample,/USDC|480|Jupiter/);
  assert.equal($('trend').hidden,false);
});
