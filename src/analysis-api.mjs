
export function makeReadApi({lookup,exitQuote,analyse,confirmedLookup,demoToken,simulateDca}){
 const failure=(status,message)=>Object.assign(new Error(message),{status});
 return async (url,kind)=>{
   const q=(url.searchParams.get('q')??'').trim();
   if(!/^(?:[1-9A-HJ-NP-Za-km-z]{32,44}|[a-z0-9][a-z0-9-]{0,79})$/.test(q))
     throw failure(400,'Enter a Solana mint or a lowercase CoinGecko ID.');
   const amount=Number(url.searchParams.get('amount')??100),days=Number(url.searchParams.get('intervalDays')??7);
   if(!Number.isFinite(amount)||amount<=0||amount>10000000||!Number.isInteger(days)||days<1||days>180)
     throw failure(400,'Use a positive USD amount and a whole interval of 1-180 days.');
   const period=Number(url.searchParams.get('period')??180);
   const monthly=url.searchParams.get('cadence')==='monthly';
   if(![30,90,180].includes(period)||amount<0.01||Math.abs(amount-Math.round(amount*100)/100)>1e-9)
     throw failure(400,'Choose 30, 90 or 180 days and an amount in whole cents.');
   const requested=url.searchParams.get('exitUnits');
   if(requested && (!/^\d{1,20}(?:\.\d{1,18})?$/.test(requested)||Number(requested)<=0))
     throw failure(400,'Use a positive token quantity for the exit quote.');
   const t=kind==='analyze'&&q==='demo-longtail'?demoToken(q):await confirmedLookup(q);
   const info={plan:{amount,days,period,monthly},source:t.source,historySource:t.historySource,token:{name:t.name,symbol:t.symbol,address:t.address}};
   let result,historyIssue;
   try{result=simulateDca(t.series.slice(-period),{amountPerBuy:amount,intervalDays:days,monthly});}
   catch(e){historyIssue=t.historyUnavailable?'Historical price service is temporarily unavailable.':e.message;}
   const units=requested||result?.units;
   const exit=t.source==='demo'
     ? {status:'unavailable',reason:'Demo data cannot produce a real exit quote.'}
     : units ? await exitQuote({mint:t.address,units,target:result?.totalInvested,compare:!requested && kind==="analyze"}).catch(()=>({status:'unavailable',reason:'Exit quote temporarily unavailable.'}))
             : {status:'unavailable',reason:'Enter a token quantity to request a quote without a simulated position.'};
   return {...info,...(kind==='analyze'?{assessment:analyse(t)}:{}),...result,historyStatus:result?'available':t.historyUnavailable?'unavailable':'insufficient-history',historyIssue,exit,
     quoteSizeBasis:requested?'user-entered':result?'simulated-position':null};
 };
}
