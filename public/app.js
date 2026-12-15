const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd=(n,price=false)=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:price?10:2,minimumFractionDigits:2}).format(n):'—';
const marketUsd=n=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2}).format(n):'—';
const dt=t=>new Date(t).toISOString().slice(0,10);
const status=(t,err=false)=>{$('watch-status').textContent=t;$('watch-status').className=err?'error':'';};
const demo=s=>s==='demo'?'<p class="source demo">DEMO DATA · Simulated, not a real token assessment.</p>':'<p class="source">LIVE · CoinGecko</p>';
const stat=(k,v)=>'<div class="stat"><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>';
async function api(path,method='GET',body){
  const r=await fetch(path,{method,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const j=await r.json();
  if(!r.ok)throw Object.assign(new Error(j.error||'Request failed.'),{status:r.status});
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
const titles={green:'Fewer warning signs',yellow:'Be careful',red:'High observed risk'};
const mints={demo:'demo-longtail',bonk:'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',boden:'3psH1Mj1f7yUfaD5gh6Zj7epE8hhrMkMETgv5TshQA4o'};
let activeMint=null,lastCurve=null,lastQuery=null;
const sampleAction='<button id="sample-instead" class="quiet" type="button">Try the sample instead</button>';
const limit=(title,detail,action='')=>'<section class="card limit"><p class="eyebrow">DATA LIMIT</p><h2>'+esc(title)+'</h2><p>'+esc(detail)+'</p>'+action+'</section>';
function verdict(t){
  if(!t?.risk)return limit('We could not conclude',t?.riskStatus==='history-unavailable'?'The historical price service is temporarily unavailable.':'There are not enough consecutive daily prices to score this token.');
  const {risk}=t;
  return '<section class="card verdict '+esc(risk.level)+'"><div>'+demo(t.source)+'<p class="eyebrow">RISK CONTEXT</p><p class="asset">'+esc(t.name)+' <span>'+esc(t.symbol)+'</span></p><h2>'+esc(titles[risk.level])+'</h2><p class="sub">Based on the signals we can see. A low score does not mean a token is safe.</p></div><div class="score"><strong>'+esc(risk.score)+'</strong><span>risk points / 100</span></div></section>'+
    '<section class="card"><h2>Why this verdict?</h2><ul class="reasons">'+risk.reasons.map(r=>{
      const band=r.points>=20?'red':r.points?'yellow':'green';
      return '<li><span class="signal '+band+'">'+(r.points>=20?'Strong signal':r.points?'Caution':'Context')+'</span><span>'+esc(r.message)+'</span><strong>+'+esc(r.points)+'</strong></li>';
    }).join('')+'</ul><div class="stats">'+stat('Price',usd(t.priceUsd,true))+stat('Market cap / valuation',marketUsd(t.marketCapUsd))+stat('DEX liquidity',marketUsd(t.liquidityUsd))+stat('24h volume',marketUsd(t.volume24hUsd))+'</div><p class="sub">A dash means the data source did not return a value. Valuation may use the fully diluted value if market cap is missing.</p></section>';
}

const planLabel=d=>'US$'+d.plan.amount+' '+(d.plan.monthly?'monthly':d.plan.days===1?'daily':'every '+d.plan.days+' days');
function principal(d){
  const q=d.exit,r=q.recovery;
  let text,title;
  if(r){
    title='Break even with '+(r.percent<0.01?'&lt;0.01':esc(r.percent))+'% of tokens';
    text='Selling about <b>'+(r.percent===0?'less than 0.01':esc(r.percent))+'%</b> could cover your contributions. The smallest sale we checked that covered the target was '+esc(r.quantity)+' '+esc(d.token.symbol)+' for '+esc(r.estimatedUsdc)+' USDC. You would keep <b>'+esc(r.remaining)+' '+esc(d.token.symbol)+'</b>.';
  }else if(Number(q.estimatedUsdc)<d.totalInvested){
    const needed=(d.totalInvested/Number(q.estimatedUsdc)-1)*100;
    title='To break even · +'+(needed<0.1?'&lt;0.1':needed.toFixed(1))+'%';
    text='To break even, estimated proceeds would have to rise by <b>'+(needed<0.1?'less than 0.1':needed.toFixed(1))+'%</b> to cover your contributions. This calculation assumes 1 USDC ≈ $1. It is not a forecast.';
  }else return '';
  return '<div class="principal"><progress aria-label="Capital recovered" max="100" value="'+Math.min(100,100*Number(q.estimatedUsdc)/d.totalInvested)+'"></progress><details><summary>'+title+'</summary><p>'+text+'</p></details></div>';
}
let selected=0,previousPlan;
const slider=$('timeline');
function explore(index){
  const curve=lastCurve.curve;
  selected=Math.max(0,Math.min(index,curve.length-1));
  slider.value=String(selected);
  for(const id of ['best','worst','latest']){
    $(id).setAttribute('aria-pressed',String($(id).point===selected));
  }
  const p=curve[selected],diff=p.value-p.invested;
  slider.setAttribute('aria-valuetext',dt(p.t)+' UTC, '+usd(p.value));
  $('snapshot').innerHTML='<b>'+dt(p.t)+' UTC</b><div>'+usd(p.value)+' on '+usd(p.invested)+' invested</div><strong>'+usd(diff)+' ('+(100*diff/p.invested).toFixed(1)+'%)</strong>';
  chart();
}
function historyTools(d){
  const curve=d.curve;
  $('history-title').textContent=d.source==='demo'?'Fictional sample':'';
  const pnl=p=>Math.round((p.value-p.invested)*100);
  const best=curve.reduce((a,b)=>pnl(a)>=pnl(b)?a:b);
  const positive=curve.filter(p=>pnl(p)>0);
  slider.max=String(curve.length-1);
  for(const [id,point] of Object.entries({best:curve.indexOf(best),worst:curve.findIndex(p=>p.t===d.worst.t),latest:curve.length-1})){
    $(id).point=point;
    $(id).onclick=()=>explore(point);
  }
  $('history-summary').textContent=positive.length+' of '+curve.length+' days above contributions.'+(positive.length?' Last above on '+dt(positive.at(-1).t)+' UTC.':'')+' Historical prices only. Drag the chart or use the slider.';
  $('share-card').hidden=!globalThis.navigator?.canShare;
  $('card-status').textContent='';
  explore(curve.length-1);
}
slider.addEventListener('input',()=>explore(Number(slider.value)));
const plot=$('dca-chart');
function scrub(e){
  const rect=plot.getBoundingClientRect();
  explore(Math.round((e.clientX-rect.left-56)/(rect.width-70)*(lastCurve.curve.length-1)));
}
plot.addEventListener('pointerdown',e=>{plot.setPointerCapture(e.pointerId);scrub(e);});
plot.addEventListener('pointermove',e=>{if(plot.hasPointerCapture(e.pointerId))scrub(e);});
const presets=[10,50,100];
function syncAmount(){
  for(const n of presets)$('set'+n).setAttribute('aria-pressed',String(Number($('amount').value)===n));
}
for(const n of presets)$('set'+n).addEventListener('click',()=>{
  $('amount').value=String(n);
  syncAmount();
});
$('amount').addEventListener('input',syncAmount);
syncAmount();
$('frequency').addEventListener('change',()=>{
  const monthly=$('frequency').value==='monthly';
  const period=$('period');
  if(monthly&&period.selectedIndex===0)period.selectedIndex=1;
  period.options[0].disabled=monthly;
});
async function exportCard(share){
  const d=lastCurve,q=d.exit,live=q.status==='quoted'&&d.source!=='demo';
  const canvas=document.createElement('canvas');
  canvas.width=1080;canvas.height=1260;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f1f5ff';ctx.fillRect(0,0,1080,1260);
  function line(t,y,size,color='#1b2540'){
    ctx.fillStyle=color;ctx.font='600 '+size+'px Arial';ctx.fillText(t,72,y,936);
  }
  const accent='#065bcf';
  line('LONG TAIL GUARDIAN    /    SOLANA',100,34,accent);
  line((d.token.symbol||'Token')+'  ·  '+(d.source==='demo'?'FICTIONAL SAMPLE':'SIMULATED BUYS'),205,44);
  line(live?(100*Number(q.estimatedUsdc)/d.totalInvested).toFixed(1)+'%':usd(d.finalValue),380,140);
  line(live?'Estimated recovery · 1 USDC ≈ $1':'Historical value only · No sale quote',450,42,accent);
  const max=Math.max(...d.curve.flatMap(p=>[p.invested,p.value]));
  for(const key of ['invested','value']){
    ctx.beginPath();ctx.strokeStyle=key==='value'?accent:'#808ba0';ctx.lineWidth=7;
    d.curve.forEach((p,i)=>ctx.lineTo(72+i*936/(d.curve.length-1),760-240*p[key]/max));ctx.stroke();
  }
  line('Blue = position     /     Gray = contributions',815,30);
  line(usd(d.totalInvested)+' invested · '+d.buyCount+' buys · '+planLabel(d),900,38);
  line(dt(d.start)+' to '+dt(d.end)+' UTC',965,35);
  if(live){
    line('Jupiter estimate   '+q.estimatedUsdc+' USDC',1040,46,accent);
    line(q.checkedAt.replace('T',' ').slice(0,19)+' UTC · No trade made',1100,32);
  }
  line(d.source==='demo'?'Fictional data for illustration only':'Data provided by CoinGecko · Excludes taxes and network fees',1190,29,accent);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  const file=new File([blob],'guardian-recovery.png',{type:'image/png'});
  if(share&&navigator.canShare?.({files:[file]}))return navigator.share({files:[file]});
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=file.name;link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
for(const id of ['download-card','share-card'])$(id).addEventListener('click',()=>exportCard(id==='share-card').catch(e=>{
  if(e.name!=='AbortError')$('card-status').textContent='Could not share. Try saving the PNG.';
}));

function recoveryReport(d){
  const q=d.exit;
  if(d.source==='demo'||q.status!=='quoted'||d.quoteSizeBasis==='user-entered'||!(d.totalInvested>0))return '';
  const proceeds=Number(q.estimatedUsdc),delta=proceeds-d.totalInvested;
  const pct=100*proceeds/d.totalInvested;
  const spot=d.assessment?.priceUsd,stamp=d.assessment?.priceUpdatedAt;
  const fresh=Number.isFinite(spot)&&spot>0&&Math.abs(Date.parse(stamp)-Date.parse(q.checkedAt))<=300000;
  const marked=Number(q.quantity)*spot;
  const signed=n=>(n>0?'+':'')+usd(n);
  const breakdown=fresh?'<div class="bridge"><div>Market change since purchases <b>'+signed(marked-d.totalInvested)+'</b></div><div>Quote vs. market <b>'+signed(proceeds-marked)+'</b></div></div>':'';
  const rows=[...(q.fractions||[]),{...q,percent:100}];
  const diff=Math.round(delta*100);
  const caption=diff===0?'Even with your contributions to the cent':usd(Math.abs(delta))+(diff<0?' short of':' above')+' your contributions';
  const equivalent=proceeds*d.buyCount/d.totalInvested;
  return '<section class="recover"><h2>'+(pct<100&&pct>=99.95?'&lt;100':pct.toFixed(1))+'% of your money back</h2>'+
    principal(d)+'<details class="routes"><summary>Compare sale sizes</summary><p>'+caption+' · About '+equivalent.toFixed(1)+' '+(d.plan.monthly?'monthly':d.plan.days===1?'daily':'weekly')+' payments out of '+esc(d.buyCount)+'</p>'+
    '<p class="sub">Assumes 1 USDC ≈ $1. Estimates exclude network fees and taxes.</p>'+
    breakdown+(rows.length>1?'<table><thead><tr><th>Sell</th>'+
      (fresh?'<th>Market (USD)</th>':'')+'<th>Quote (USDC)</th></tr></thead><tbody>'+
      rows.map(r=>'<tr><th scope="row">'+esc(r.percent)+'%</th>'+
        (fresh?'<td>'+usd(Number(r.quantity)*spot)+'</td>':'')+
        '<td>'+(r.status==='quoted'?Number(r.estimatedUsdc).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6}):'Unavailable')+'</td></tr>').join('')+
      '</tbody></table><p class="sub">Each row is a separate Jupiter estimate. Do not add them together.</p>':'')+
    (fresh?'<p class="sub">CoinGecko market price updated '+esc(new Date(stamp).toISOString().slice(11,19))+' UTC. Differences can reflect timing, fees and liquidity.</p>':'<p class="sub">No verified market price within five minutes of this quote.</p>')+'</details></section>';
}
function comparison(d){
  if(d.historyStatus!=='available')return limit(d.historyStatus==='unavailable'?'Historical data is unavailable':'Not enough price history',d.historyIssue||'We cannot simulate recurring purchases for this token.',d.source==='demo'?'':sampleAction);
  const q=d.exit;
  const sample=d.source==='demo';
  const quote=sample?'<strong>'+usd(d.finalValue)+'</strong>':q.status==='quoted' ? '<strong>'+esc(Number(q.estimatedUsdc).toLocaleString('en-US',{maximumFractionDigits:Number(q.estimatedUsdc)<1?6:2}))+' <small>USDC</small></strong>' :
    '<p class="quote-limit">'+esc(q.status==='no-route'?'No quote found on the routes we checked':'We couldn’t get a quote right now')+'</p>';
  const rawUnits=Number(q.quantity??d.units);
  const quantity=new Intl.NumberFormat('en-US',{maximumFractionDigits:rawUnits<1?6:2}).format(rawUnits);
  const shownQuantity=rawUnits>0&&rawUnits<0.000001?'less than 0.000001':'about '+quantity;
  return '<section class="receipt" aria-label="'+(sample?'Sample estimate':'Exit quote')+'"><div class="quote-panel"><header class="receipt-head"><h2><span class="token-mark" aria-hidden="true">'+esc((d.token.symbol||d.token.name||'?').slice(0,1).toUpperCase())+'</span>'+esc(d.token.symbol||d.token.name)+'</h2><span class="not-trade">No trade made</span></header>'+
    '<p class="eyebrow">'+(sample?'Estimated value at the last daily price · sample only':'Estimated sale')+'</p><div class="exit-amount">'+quote+'</div>'+
    (sample?'<p class="quote-explainer">Fictional example. This is a theoretical value, not a sale quote.</p>':q.status==='quoted'?'':
      '<p class="quote-explainer">This doesn’t mean the token can’t be sold.</p><div class="recovery"><button id="retry-quote" class="quiet" type="button">Try again</button>'+sampleAction+'</div><p id="retry-note" class="quote-meta" role="status"></p>')+
    (sample?'':'<details class="quote-info"><summary>Quote details</summary><p class="receipt-size">For '+esc(shownQuantity)+' '+esc(d.token.symbol||'tokens')+'</p>')+
    (q.status==='quoted'?'<p>'+esc(q.estimatedUsdc)+' USDC · Nothing was sold. USDC is a digital currency designed to track the US dollar.</p>':'')+(sample?'':'</details>')+
    (q.checkedAt?'<p class="quote-meta">'+esc(q.checkedAt.slice(0,10)+' · '+q.checkedAt.slice(11,16)+' UTC')+' <span aria-hidden="true">/</span> Jupiter Metis</p>':'')+'</div>'+
    recoveryReport(d)+'<dl class="ledger"><div><dt>Simulated buys <small class="ledger-rule">'+planLabel(d)+' · '+esc(d.buyCount)+' buys<br>'+dt(d.start)+' to '+dt(d.end)+' UTC</small></dt><dd>'+usd(d.totalInvested)+'</dd></div>'+
    (sample?'':'<div><dt>Last daily value<small class="ledger-rule">'+dt(d.end)+' UTC</small></dt><dd>'+usd(d.finalValue)+'</dd></div>')+'</dl>'+
    (sample?'':'<p class="receipt-note">1 USDC ≈ $1 · Excludes network fees and taxes.</p>')+'</section>';

}
function chart(){
  if(!lastCurve?.curve?.length)return;
  const c=$('dca-chart'),ctx=c.getContext('2d'),w=c.clientWidth||840,h=166,ratio=globalThis.devicePixelRatio||1;
  c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);
  const {curve,worst}=lastCurve, left=56, top=14, right=w-14,bottom=h-32;
  const max=Math.max(...curve.map(p=>Math.max(p.invested,p.value)),1)*1.08;
  const x=i=>left+(curve[i].t-curve[0].t)/Math.max(1,curve.at(-1).t-curve[0].t)*(right-left), y=v=>bottom-v/max*(bottom-top);
  ctx.font='11px system-ui';ctx.fillStyle='#626976';ctx.strokeStyle='#e4e9f1';ctx.lineWidth=1;
  const axis=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
  for(let i=0;i<=2;i++){const v=max*i/2, yy=y(v);ctx.fillText('$'+axis.format(v),3,yy+4);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke();}
  ctx.fillText(dt(curve[0].t),left,h-8);ctx.textAlign='right';ctx.fillText(dt(curve.at(-1).t),right,h-8);
  if(ctx.fill&&ctx.closePath){
    ctx.beginPath();curve.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](x(i),y(p.value)));
    ctx.lineTo(right,bottom);ctx.lineTo(left,bottom);ctx.closePath();ctx.fillStyle='#e3efff';ctx.fill();
  }
  for(const [key,color] of [['invested','#8895a7'],['value','#0972ed']]){
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=2.5;
    curve.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](x(i),y(p[key])));ctx.stroke();
  }
  if(curve[selected]){
    const xx=x(selected);
    ctx.beginPath();ctx.strokeStyle='#4774b0';ctx.lineWidth=1;ctx.moveTo(xx,top);ctx.lineTo(xx,bottom);ctx.stroke();
    ctx.beginPath();ctx.fillStyle='#086ae5';ctx.arc(xx,y(curve[selected].value),5,0,Math.PI*2);ctx.fill();
  }
  const i=curve.findIndex(p=>p.t===worst.t);
  if(i>=0&&worst.pnl<0){ctx.fillStyle='#d67000';ctx.beginPath();ctx.arc(x(i),y(curve[i].value),5,0,2*Math.PI);ctx.fill();}
}
const f=$('analyze-form'),input=$('analyze-q'),button=$('analyze-button'),result=$('analyze-result'),err=$('input-error');
const setStatus=t=>{$('analyze-status').textContent=t;};
function bindSample(){
  $('sample-instead')?.addEventListener('click',()=>{
    if(!button.disabled){input.value=mints.demo;return analyze();}
  });
}
async function analyze({retry=false}={}){
  if(button.disabled)return;
  const q=retry?lastQuery:input.value.trim();
  if(!q)return;
  err.hidden=true;input.removeAttribute('aria-invalid');
  if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q)&&q!=='demo-longtail'){
    err.textContent='Paste a valid Solana token address, or choose an example above.';err.hidden=false;input.setAttribute('aria-invalid','true');input.focus();return;
  }
  const amount=$('amount');
  if(!retry&&amount.reportValidity&&!amount.reportValidity())return;
  const cadence=$('frequency').value||'7';
  const plan=retry?previousPlan:{amount:amount.value||100,cadence,intervalDays:cadence==='monthly'?30:cadence,period:parseInt($('period').value)||180};
  $('controls').disabled=true;
  button.disabled=true;button.textContent='Analyzing…';result.setAttribute('aria-busy','true');
  if(!retry){$('trend').hidden=true;$('chart-section').hidden=true;$('chart-section').open=false;$('analysis-details').innerHTML='';lastCurve=null;activeMint=null;$('watch-use').hidden=true;}
  setStatus('Checking the token and available exit routes.');
  if(!retry)result.innerHTML='<div class="loading" role="status">Checking prices and routes…</div>';
  try{
    const d=await api('/api/analyze?'+new URLSearchParams({q,...plan}));
    if(retry&&d.historyStatus!=='available')throw new Error('Retry did not return a complete result.');
    result.innerHTML=comparison(d);
    const retryButton=$('retry-quote');
    retryButton?.addEventListener('click',()=>analyze({retry:true}));
    lastQuery=q;previousPlan=plan;
    if(d.historyStatus==='available'){
      lastCurve=d;
      const worst=d.worst;
      $('analysis-details').innerHTML='<section class="simulation"><h2>Simulation</h2><p class="sub">'+planLabel(d)+' · '+esc(d.buyCount)+' buys · '+dt(d.start)+' to '+dt(d.end)+' UTC. No fees or taxes included.</p><div class="stats">'+stat('Worst open loss',usd(Math.min(0,worst.pnl)))+stat('Largest drop excluding deposits',d.maxDrawdownPct+'%')+'</div><p class="sub">'+esc(d.historySource??'CoinGecko daily prices')+'</p></section>'+verdict(d.assessment);
      $('chart-section').hidden=false;
      $('trend').hidden=false;
      const loss=$('trend-loss');
      loss.hidden=!(worst.pnl<0);
      loss.textContent=worst.pnl<0?'Worst loss '+usd(worst.pnl):'';
      historyTools(d);
      $('intro').hidden=true;$('search-summary').hidden=false;$('search').open=false;
    }else{
      result.innerHTML+=verdict(d.assessment);
    }
    bindSample();
    activeMint=d.token?.address??null;$('watch-use').hidden=!activeMint;
    setStatus('Analysis ready.');
    if(d.historyStatus==='available'){
      result.setAttribute('tabindex','-1');
      result.focus({preventScroll:true});
      globalThis.scrollTo?.(0,0);
    }
  }catch(e){
    if(retry){
      const note=$('retry-note');
      if(note)note.textContent='Still unavailable. The last simulation is shown below.';
      setStatus('Still unavailable. Your previous simulation has been kept.');
      return;
    }
    result.innerHTML=limit('We could not conclude',e.status===404?'The token was not found in the sources we checked.':'Live data is unavailable right now. No risk score or simulation was generated.',q===mints.demo?'':sampleAction);
    bindSample();
    setStatus('Analysis unavailable.');
  }finally{$('controls').disabled=false;button.disabled=false;button.textContent='Check';result.setAttribute('aria-busy','false');}
}
f.addEventListener('submit',e=>{e.preventDefault();return analyze();});
for(const [name,mint] of Object.entries(mints)) $('example-'+name).addEventListener('click',()=>{if(!button.disabled){input.value=mint;return analyze();}});
$('watch-use').addEventListener('click',()=>{if(activeMint){$('watch-q').value=activeMint;$('watch-form').requestSubmit();}});
globalThis.addEventListener?.('resize',()=>{if(!$('trend').hidden)chart();});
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
  $('connection').textContent=s.demo?'Live data is not configured. Sample data is available.':'LIVE CONFIGURED · Each result shows its source';
  $('connection').classList.toggle('demo',s.demo);
  if(s.readOnly)return;
  $('watch').hidden=false;
  refresh().catch(e=>status(e.message,true));
  $('watch-mode').textContent=s.watchIntervalMinutes?'Automatic checks every '+s.watchIntervalMinutes+' minutes while the server runs.':'Manual checks enabled. Periodic checks are optional.';
  if(s.watchIntervalMinutes)setInterval(()=>refresh().catch(()=>{}),30000);
}).catch(()=>{$('connection').textContent='Data source not confirmed.';});
