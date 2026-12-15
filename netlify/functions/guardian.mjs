
process.env.GUARDIAN_PUBLIC_APIS ??= '1';
import {demoToken} from '../../src/demo.mjs';
import {simulateDca} from '../../src/dca.mjs';
import {volatilityFromSeries,scoreRisk} from '../../src/risk.mjs';
import {makeReadApi} from '../../src/analysis-api.mjs';
const data=await import('../../src/coingecko.mjs');
const {quoteExit}=await import('../../src/exit-quote.mjs');
const confirmedLookup=async q=>{
 const t=await data.fetchToken(q);
 if(t.source!=='coingecko')throw Object.assign(new Error('Cannot conclude: live market data is unavailable.'),{status:503});
 return t;
};
function analyse(token){
 const {series,...rest}=token;
 const volatility=volatilityFromSeries(series.slice(-31));
 if(token.source!=='demo'&&volatility===null)
   return {...rest,risk:null,riskStatus:token.historyUnavailable?'history-unavailable':'insufficient-history'};
 return {...rest,risk:scoreRisk({...rest,volatility30dPct:volatility})};
}
const read=makeReadApi({exitQuote:quoteExit,analyse,confirmedLookup,demoToken,simulateDca});
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
export const config={path:['/api/status','/api/analyze']};
export default async request=>{
 if(request.method!=='GET')return json({error:'Method not allowed.'},405);
 const url=new URL(request.url);
 if(url.pathname==='/api/status')return json({demo:!data.liveMarketEnabled,readOnly:true,watchIntervalMinutes:0});
 if(url.pathname!=='/api/analyze')return json({error:'Not found.'},404);
 try{return json(await read(url,'analyze'));}
 catch(e){
  const status=[400,404,429,503].includes(e.status)?e.status:503;
  return json({error:status===400?e.message:status===404?'Token not found.':'Live data is unavailable right now.'},status);
 }
};

