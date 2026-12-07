import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {fetchToken,hasApiKey,snapshotOf} from './src/coingecko.mjs';
import {scoreRisk,volatilityFromSeries} from './src/risk.mjs';
import {simulateDca} from './src/dca.mjs';
import {WatchStore} from './src/watch.mjs';

const dir=fileURLToPath(new URL('.',import.meta.url));
const staticFiles={'/':['index.html','text/html'],'/styles.css':['styles.css','text/css'],'/app.js':['app.js','text/javascript']};
const error=(status,message)=>Object.assign(new Error(message),{status});
const query=q=>{
  const input=typeof q==='string'?q.trim():'';
  if(!/^(?:[1-9A-HJ-NP-Za-km-z]{32,44}|[a-z0-9][a-z0-9-]{0,79})$/.test(input))
    throw error(400,'Enter a Solana mint or a lowercase CoinGecko ID.');
  return input;
};
function json(res,status,value){
  res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
  res.end(JSON.stringify(value));
}
async function readBody(req){
  if(req.headers['content-type']?.split(';')[0]!=='application/json')throw error(415,'Expected JSON.');
  const chunks=[];let size=0;
  for await(const chunk of req){
    size+=chunk.length;if(size>2048)throw error(413,'Request is too large.');
    chunks.push(chunk);
  }
  try{
    const value=JSON.parse(Buffer.concat(chunks).toString());
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();
    return value;
  }catch{throw error(400,'Invalid JSON.');}
}
function analyse(token){
  const {series,...rest}=token;
  return {...rest,risk:scoreRisk({...rest,volatility30dPct:volatilityFromSeries(series.slice(-31))})};
}

export function createApp({lookup=fetchToken,watch=new WatchStore(resolve(dir,'data/watchlist.json')),live=hasApiKey,interval=0}={}){
  let run;
  const mode=live?'coingecko':'demo';
  const visible=()=>watch.list().filter(i=>i.lastSnapshot?.source===mode);
  const compare=async()=>{
    if(run)return run;
    run=(async()=>{
      const results=[];
      for(const item of visible()){
        try{
          const t=await lookup(item.key,{snapshotOnly:true});
          if(t.source!==mode||![t.priceUsd,t.liquidityUsd,t.volume24hUsd].some(x=>Number.isFinite(x)&&x>=0))
            throw new Error('No fresh snapshot; previous baseline kept.');
          if(!visible().some(i=>i.key===item.key))continue;
          const alerts=watch.check(item.key,snapshotOf(t));
          results.push({key:item.key,label:item.label,source:t.source,alerts});
        }catch(e){results.push({key:item.key,label:item.label,error:e.message,alerts:[]});}
      }
      return results;
    })();
    try{return await run;}finally{run=null;}
  };
  const server=createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try{
      const u=new URL(req.url,'http://localhost');
      if(u.pathname.startsWith('/api/')&&!['GET','HEAD'].includes(req.method)){
        if(req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)throw error(403,'Cross-origin writes are not allowed.');
      }
      const path=u.pathname,method=req.method;
      if(path==='/api/status'&&method==='GET') return json(res,200,{demo:!live,watchIntervalMinutes:interval});
      if(path==='/api/token'&&method==='GET') return json(res,200,analyse(await lookup(query(u.searchParams.get('q')))));
      if(path==='/api/dca'&&method==='GET'){
        const q=query(u.searchParams.get('q'));
        const amount=Number(u.searchParams.get('amount')??100),days=Number(u.searchParams.get('intervalDays')??7);
        if(!Number.isFinite(amount)||amount<=0||amount>10000000||!Number.isInteger(days)||days<1||days>180)
          throw error(400,'Use a positive USD amount and a whole interval of 1–180 days.');
        const t=await lookup(q);
        let result;
        try{result=simulateDca(t.series,{amountPerBuy:amount,intervalDays:days});}
        catch(e){throw error(422,e.message);}
        return json(res,200,{source:t.source,historySource:t.historySource,token:{name:t.name,symbol:t.symbol},...result});
      }
      if(path==='/api/watch'){
        if(method==='GET')return json(res,200,{items:visible()});
        if(method==='POST'){
          if(visible().length>=10)throw error(409,'Watchlist limit: 10 tokens.');
          const {q}=await readBody(req);
          const t=await lookup(query(q),{snapshotOnly:true});
          if(t.source!==mode)throw error(503,'No fresh market data; token was not added to the watchlist.');
          return json(res,200,{item:watch.add(t.address||t.id,t.name,snapshotOf(t)),source:t.source});
        }
        if(method==='DELETE'){
          const {key}=await readBody(req);
          return json(res,200,{removed:visible().some(i=>i.key===key)&&watch.remove(key,mode)});
        }
      }
      if(path==='/api/watch/check'&&method==='POST')return json(res,200,{results:await compare()});
      const asset=Object.hasOwn(staticFiles,path)?staticFiles[path]:undefined;
      if(asset&&method==='GET'){
        const data=await readFile(resolve(dir,'public',asset[0]));
        res.writeHead(200,{'content-type':asset[1]+'; charset=utf-8'});
        return res.end(data);
      }
      return json(res,404,{error:'Not found'});
    }catch(e){
      return json(res,e.status??500,{error:e.status?e.message:'Unexpected error. Try again.'});
    }
  });
  if(interval>=5){
    const timer=setInterval(()=>void compare().catch(()=>{}),interval*60000);
    timer.unref();
    server.once('close',()=>clearInterval(timer));
  }
  return server;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.env.PORT??3000),host=process.env.HOST||'127.0.0.1';
  const n=Number(process.env.WATCH_INTERVAL_MINUTES);
  const interval=Number.isInteger(n)&&n>=5&&n<=1440?n:0;
  createApp({interval}).listen(port,host,()=>console.log('Long Tail Guardian listening on http://'+host+':'+port+' ('+(hasApiKey?'live with labeled demo fallback':'demo data')+')'));
}
