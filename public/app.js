const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd=(n,price=false)=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:price?10:2,minimumFractionDigits:2}).format(n):'Not found';
const dt=t=>new Date(t).toISOString().slice(0,10);
const status=(t,err=false)=>{$('watch-status').textContent=t;$('watch-status').className=err?'error':'';};
const demo=s=>s==='demo'?'<p class="source demo">DEMO DATA · Simulated, not a real token assessment.</p>':'<p class="source">LIVE · CoinGecko</p>';
const stat=(k,v)=>'<div class="stat"><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>';
async function api(path,method='GET',body){
  const r=await fetch(path,{method,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const j=await r.json();
  if(!r.ok)throw new Error(j.error||'Request failed.');
  return j;
}
function form(id,out,run){
  const f=$(id);
  f.addEventListener('submit',async e=>{
    e.preventDefault();
    const b=f.querySelector('button');b.disabled=true;
    if(out)$(out).textContent='Checking…';
    try{await run();}catch(e){
      if(out)$(out).innerHTML='<p class="error">'+esc(e.message)+'</p>';else status(e.message,true);
    }finally{b.disabled=false;}
  });
}
form('risk-form','risk-result',async()=>{
  const t=await api('/api/token?q='+encodeURIComponent($('risk-q').value.trim()));
  const titles={green:'Lower observed risk',yellow:'Caution',red:'High observed risk'};
  $('risk-result').innerHTML='<div class="result">'+demo(t.source)+'<h3>'+esc(t.name)+' '+esc(t.symbol)+'</h3><p><span class="badge '+esc(t.risk.level)+'">'+esc(titles[t.risk.level])+' · '+t.risk.score+'/100</span></p>'+
    (t.fallbackReason?'<p>'+esc(t.fallbackReason)+'</p>':'')+
    '<div class="stats">'+stat('Token price',usd(t.priceUsd,true))+stat('DEX liquidity',usd(t.liquidityUsd))+stat('24h volume',usd(t.volume24hUsd))+'</div>'+
    (t.ageBasis?'<p class="sub">Age source: '+esc(t.ageBasis)+'</p>':'')+
    '<ul>'+t.risk.reasons.map(r=>'<li>'+esc(r.message)+'</li>').join('')+'</ul><p class="sub">A low score is not a safety certification.</p></div>';
});
form('dca-form','dca-result',async()=>{
  $('dca-chart').hidden=true;
  const p=new URLSearchParams({q:$('dca-q').value.trim(),amount:$('dca-amount').value,intervalDays:$('dca-interval').value});
  const d=await api('/api/dca?'+p);
  $('dca-result').innerHTML='<div class="result">'+demo(d.source)+'<h3>'+esc(d.token.name)+'</h3><p>'+dt(d.start)+' to '+dt(d.end)+' (UTC) · '+d.buyCount+' buys</p><div class="stats">'+
   stat('Contributed',usd(d.totalInvested))+stat('Final value',usd(d.finalValue))+stat('Net result',usd(d.pnl)+' ('+d.pnlPct+'%)')+
   stat('Lowest portfolio value',usd(d.minimumValue))+stat('Worst open loss',usd(Math.min(0,d.worst.pnl)))+
   stat('Max drawdown excluding deposits',d.maxDrawdownPct+'%')+stat('Buy once on day one',usd(d.lumpSum.finalValue))+
   '</div><p class="sub">'+esc(d.historySource??(d.source==='demo'?'Deterministic demo series':'CoinGecko daily prices'))+'. No fees, slippage, taxes or guaranteed execution. '+(d.worst.pnl<0?'Worst open loss: '+dt(d.worst.t)+'.':'No open loss in this sample.')+'</p><p class="sub">Mint line: portfolio value. Gray line: contributions.</p></div>';
  const c=$('dca-chart'),ctx=c.getContext('2d'),w=c.width,h=c.height;
  c.hidden=false;ctx.clearRect(0,0,w,h);
  const max=Math.max(...d.curve.map(p=>Math.max(p.invested,p.value)))*1.06;
  for(const [key,color] of [['invested','#b2c0d3'],['value','#8ff0cb']]){
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=3;
    d.curve.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](10+i/(d.curve.length-1)*(w-20),h-12-p[key]/max*(h-24)));
    ctx.stroke();
  }
});
async function refresh(){
  const {items}=await api('/api/watch');
  $('watch-result').innerHTML=items.length?items.map(i=>'<article class="watch">'+demo(i.lastSnapshot.source)+'<p><strong>'+esc(i.label)+'</strong> · Price '+esc(usd(i.lastSnapshot.priceUsd,true))+' · Liquidity '+esc(usd(i.lastSnapshot.liquidityUsd))+'</p><p class="sub">Last sampled '+esc(new Date(i.lastSnapshot.t).toLocaleString())+'</p>'+
    (i.alerts.length?'<ul>'+i.alerts.map(a=>'<li class="'+esc(a.severity)+'">'+esc(a.severity.toUpperCase())+' · '+esc(a.message)+'</li>').join('')+'</ul>':'<p class="sub">No alerts recorded yet.</p>')+
    '<button type="button" class="quiet" data-remove="'+esc(i.key)+'">Remove</button></article>').join(''):'<p>No watched tokens yet.</p>';
}
form('watch-form',null,async()=>{status('Adding token…');await api('/api/watch','POST',{q:$('watch-q').value.trim()});await refresh();status('Token saved.');});
$('watch-result').addEventListener('click',async e=>{
  const key=e.target.dataset?.remove;if(!key)return;
  try{await api('/api/watch','DELETE',{key});await refresh();status('Token removed.');}catch(e){status(e.message,true);}
});
$('watch-check').addEventListener('click',async()=>{
  const b=$('watch-check');b.disabled=true;status('Checking watchlist…');
  try{
    const {results}=await api('/api/watch/check','POST');await refresh();
    const failures=results.filter(r=>r.error),count=results.reduce((n,r)=>n+r.alerts.length,0);
    status(results.length?count+' new alert(s). '+(failures.length?failures.map(r=>r.label+': '+r.error).join(' · '):'All checks completed.'):'Add a token first.',failures.length>0);
  }catch(e){status(e.message,true);}finally{b.disabled=false;}
});
api('/api/status').then(s=>{
  $('connection').textContent=s.demo?'DEMO DATA · No live key configured':'LIVE CONFIGURED · Each result shows its source';
  $('connection').classList.toggle('demo',s.demo);
  $('watch-mode').textContent=s.watchIntervalMinutes?'Automatic checks every '+s.watchIntervalMinutes+' minutes while the server runs.':'Manual checks enabled. Periodic checks are optional.';
  if(s.watchIntervalMinutes)setInterval(()=>refresh().catch(()=>{}),30000);
}).catch(()=>{$('connection').textContent='Data source not confirmed.';});
refresh().catch(e=>status(e.message,true));
